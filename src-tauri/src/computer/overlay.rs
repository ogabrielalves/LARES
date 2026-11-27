//! Marcações azuis na tela:
//! - uma borda azul em volta da janela em que o Claude está mexendo, e uma vinheta azul por cima
//!   dela (forte nas beiradas, transparente no meio); as duas acompanham a janela se ela mudar de lugar e somem
//!   quando a janela fecha ou minimiza;
//! - um cursor azul com o nome "Claudios" (só nas ferramentas próprias; com o cua-driver,
//!   o cursor é o dele).
//! As janelas deixam o clique passar, nunca pegam o foco e ficam fora dos prints.
//! Tudo some sozinho depois de um tempo sem ação.

use std::sync::atomic::{AtomicBool, AtomicI32, AtomicIsize, Ordering};
use std::sync::OnceLock;
use std::thread::sleep;
use std::time::Duration;

use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{COLORREF, HINSTANCE, HWND, LPARAM, LRESULT, POINT, RECT, SIZE, WPARAM};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS};
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::*;

/// Azul do Claudios (RGB 37, 99, 235). COLORREF é 0x00BBGGRR.
const BLUE: COLORREF = COLORREF(0x00EB_6325);
/// Cor "transparente" da janela do cursor.
const KEY: COLORREF = COLORREF(0x00FF_00FF);
const WHITE: COLORREF = COLORREF(0x00FF_FFFF);

const PW: i32 = 132; // largura da janela do cursor
const PH: i32 = 46; // altura
const TIP: i32 = 15; // centro do anel dentro da janela
const EDGE: i32 = 2; // espessura da borda
const POINTER_IDLE_MS: u32 = 4000;
const FRAME_IDLE_MS: u32 = 20_000;
const TRACK_MS: u32 = 80;

const WM_SHOW_AT: u32 = WM_APP + 1;
const WM_FRAME: u32 = WM_APP + 2;
const WM_HIDE_FRAME: u32 = WM_APP + 3;
const WM_CLEAR: u32 = WM_APP + 4;
const POINTER_TIMER: usize = 1;
const FRAME_TIMER: usize = 2;
const TRACK_TIMER: usize = 3;

static POINTER: AtomicIsize = AtomicIsize::new(0);
static EDGES: [AtomicIsize; 4] = [const { AtomicIsize::new(0) }; 4];
/// Vinheta azul por cima da janela alvo: forte nas bordas e quase transparente no meio.
static FILL: AtomicIsize = AtomicIsize::new(0);
/// Tamanho da vinheta já desenhada (só redesenha quando a janela muda de tamanho).
static FILL_W: AtomicI32 = AtomicI32::new(0);
static FILL_H: AtomicI32 = AtomicI32::new(0);
/// Opacidade na beirada (45%) e no meio (0%).
const VIGNETTE_EDGE: f32 = 0.45;
const VIGNETTE_CENTER: f32 = 0.0;

/// Opacidade da vinheta (0 a 255) num ponto de uma janela `w` x `h`.
pub fn vignette_alpha(x: i32, y: i32, w: i32, h: i32) -> u8 {
    let dx = (x.min(w - 1 - x)).max(0) as f32 + 0.5;
    let dy = (y.min(h - 1 - y)).max(0) as f32 + 0.5;
    // distância "arredondada" até a borda: os cantos ficam um pouco mais fortes
    let d = dx * dy / (dx * dx + dy * dy).sqrt();
    // a faixa azul ocupa uns 12% do lado menor (entre 36 e 110 px)
    let fall = ((w.min(h) as f32) * 0.12).clamp(36.0, 110.0);
    let t = (d / fall).min(1.0);
    let k = (1.0 - t) * (1.0 - t);
    ((VIGNETTE_CENTER + (VIGNETTE_EDGE - VIGNETTE_CENTER) * k) * 255.0).round() as u8
}

/// Pixels BGRA pré-multiplicados da vinheta, de cima para baixo.
pub fn vignette_pixels(w: i32, h: i32) -> Vec<u8> {
    let (w, h) = (w.max(1), h.max(1));
    let mut px = vec![0u8; (w * h * 4) as usize];
    for y in 0..h {
        for x in 0..w {
            let a = vignette_alpha(x, y, w, h) as u32;
            let i = ((y * w + x) * 4) as usize;
            px[i] = (235 * a / 255) as u8; // B
            px[i + 1] = (99 * a / 255) as u8; // G
            px[i + 2] = (37 * a / 255) as u8; // R
            px[i + 3] = a as u8;
        }
    }
    px
}

/// Desenha a vinheta na janela `f`, no tamanho e posição dados.
unsafe fn paint_vignette(f: HWND, x: i32, y: i32, w: i32, h: i32) -> bool {
    unsafe {
        let screen = GetDC(None);
        let mem = CreateCompatibleDC(Some(screen));
        let info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut bits: *mut core::ffi::c_void = std::ptr::null_mut();
        let ok = match CreateDIBSection(Some(mem), &info, DIB_RGB_COLORS, &mut bits, None, 0) {
            Ok(bmp) if !bits.is_null() => {
                let px = vignette_pixels(w, h);
                std::ptr::copy_nonoverlapping(px.as_ptr(), bits as *mut u8, px.len());
                let old = SelectObject(mem, bmp.into());
                let blend = BLENDFUNCTION {
                    BlendOp: AC_SRC_OVER as u8,
                    BlendFlags: 0,
                    SourceConstantAlpha: 255,
                    AlphaFormat: AC_SRC_ALPHA as u8,
                };
                let pos = POINT { x, y };
                let size = SIZE { cx: w, cy: h };
                let src = POINT { x: 0, y: 0 };
                let r = UpdateLayeredWindow(f, Some(screen), Some(&pos), Some(&size), Some(mem), Some(&src), COLORREF(0), Some(&blend), ULW_ALPHA);
                SelectObject(mem, old);
                let _ = DeleteObject(bmp.into());
                r.is_ok()
            }
            _ => false,
        };
        let _ = DeleteDC(mem);
        ReleaseDC(None, screen);
        ok
    }
}
/// Janela marcada pela borda (0 = nenhuma).
static TARGET: AtomicIsize = AtomicIsize::new(0);
static LAST_X: AtomicI32 = AtomicI32::new(0);
static LAST_Y: AtomicI32 = AtomicI32::new(0);
static HAS_POS: AtomicBool = AtomicBool::new(false);
static STARTED: OnceLock<()> = OnceLock::new();

fn hwnd(a: &AtomicIsize) -> Option<HWND> {
    let v = a.load(Ordering::SeqCst);
    (v != 0).then_some(HWND(v as *mut _))
}

fn ensure() -> Option<HWND> {
    STARTED.get_or_init(|| {
        let (tx, rx) = std::sync::mpsc::channel::<()>();
        std::thread::spawn(move || unsafe { ui_thread(tx) });
        let _ = rx.recv_timeout(Duration::from_secs(2));
    });
    hwnd(&POINTER)
}

fn post(msg: u32, a: isize, b: isize) {
    if let Some(h) = ensure() {
        unsafe {
            let _ = PostMessageW(Some(h), msg, WPARAM(a as usize), LPARAM(b));
        }
    }
}

/// Põe a borda azul em volta de uma janela (ou da janela-raiz dela).
pub fn frame_window(window: isize) {
    if window == 0 {
        return;
    }
    let root = unsafe { GetAncestor(HWND(window as *mut _), GA_ROOT) };
    let w = if root.is_invalid() { window } else { root.0 as isize };
    // Nunca marca as próprias janelas da borda/cursor/véu.
    if w == POINTER.load(Ordering::SeqCst)
        || w == FILL.load(Ordering::SeqCst)
        || EDGES.iter().any(|e| e.load(Ordering::SeqCst) == w)
    {
        return;
    }
    post(WM_FRAME, w, 0);
}

/// Borda na janela que está embaixo de um ponto da tela.
pub fn frame_at(x: i32, y: i32) {
    if let Some(w) = super::win::root_window_at(x, y) {
        frame_window(w);
    }
}

/// Borda na janela em foco (para onde vai o teclado).
pub fn frame_foreground() {
    if let Some(w) = super::win::foreground_window() {
        frame_window(w);
    }
}

pub fn hide_frame() {
    post(WM_HIDE_FRAME, 0, 0);
}

/// Some com tudo na hora (fim da tarefa). Não abre nada se ainda não desenhou nada.
pub fn clear_all() {
    if STARTED.get().is_some() {
        post(WM_CLEAR, 0, 0);
    }
}

/// Põe o cursor azul num ponto da tela (pixels reais).
pub fn show_at(x: i32, y: i32) {
    LAST_X.store(x, Ordering::SeqCst);
    LAST_Y.store(y, Ordering::SeqCst);
    HAS_POS.store(true, Ordering::SeqCst);
    post(WM_SHOW_AT, x as isize, y as isize);
}

/// Leva o cursor azul até o ponto deslizando, para o usuário ver para onde ele vai.
pub fn glide_to(x: i32, y: i32) {
    if ensure().is_none() {
        return;
    }
    let (fx, fy) = if HAS_POS.load(Ordering::SeqCst) {
        (LAST_X.load(Ordering::SeqCst), LAST_Y.load(Ordering::SeqCst))
    } else {
        (x, y)
    };
    let steps = 14;
    for i in 1..=steps {
        // ease-out: começa rápido e chega devagar
        let t = i as f64 / steps as f64;
        let e = 1.0 - (1.0 - t).powi(3);
        show_at(fx + ((x - fx) as f64 * e) as i32, fy + ((y - fy) as f64 * e) as i32);
        sleep(Duration::from_millis(16));
    }
    show_at(x, y);
    sleep(Duration::from_millis(90));
}

unsafe fn ui_thread(ready: std::sync::mpsc::Sender<()>) {
    unsafe {
        let Ok(module) = GetModuleHandleW(None) else {
            let _ = ready.send(());
            return;
        };
        let inst = HINSTANCE(module.0);
        let pointer_class = WNDCLASSEXW {
            cbSize: size_of::<WNDCLASSEXW>() as u32,
            lpfnWndProc: Some(pointer_proc),
            hInstance: inst,
            lpszClassName: w!("ClaudiosPointer"),
            ..Default::default()
        };
        let edge_class = WNDCLASSEXW {
            cbSize: size_of::<WNDCLASSEXW>() as u32,
            lpfnWndProc: Some(edge_proc),
            hInstance: inst,
            hbrBackground: CreateSolidBrush(BLUE),
            lpszClassName: w!("ClaudiosEdge"),
            ..Default::default()
        };
        RegisterClassExW(&pointer_class);
        RegisterClassExW(&edge_class);

        let ex = WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
        let make = |class: PCWSTR, w: i32, h: i32| {
            CreateWindowExW(ex, class, w!("Claudios"), WS_POPUP, 0, 0, w, h, None, None, Some(inst), None).ok()
        };

        if let Some(p) = make(w!("ClaudiosPointer"), PW, PH) {
            let _ = SetLayeredWindowAttributes(p, KEY, 0, LWA_COLORKEY);
            let _ = SetWindowDisplayAffinity(p, WDA_EXCLUDEFROMCAPTURE);
            POINTER.store(p.0 as isize, Ordering::SeqCst);
        }
        for slot in &EDGES {
            if let Some(e) = make(w!("ClaudiosEdge"), 1, 1) {
                let _ = SetLayeredWindowAttributes(e, COLORREF(0), 235, LWA_ALPHA);
                let _ = SetWindowDisplayAffinity(e, WDA_EXCLUDEFROMCAPTURE);
                slot.store(e.0 as isize, Ordering::SeqCst);
            }
        }
        if let Some(f) = make(w!("ClaudiosEdge"), 1, 1) {
            // a vinheta usa transparência por pixel (UpdateLayeredWindow), sem SetLayeredWindowAttributes
            let _ = SetWindowDisplayAffinity(f, WDA_EXCLUDEFROMCAPTURE);
            FILL.store(f.0 as isize, Ordering::SeqCst);
        }
        let _ = ready.send(());

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }
}

const SHOW: SET_WINDOW_POS_FLAGS = SET_WINDOW_POS_FLAGS(SWP_NOACTIVATE.0 | SWP_SHOWWINDOW.0);

/// Retângulo visível da janela, ou None se ela não está à vista.
unsafe fn visible_rect(w: HWND) -> Option<RECT> {
    unsafe {
        if !IsWindow(Some(w)).as_bool() || !IsWindowVisible(w).as_bool() || IsIconic(w).as_bool() {
            return None;
        }
        let mut cloaked = 0u32;
        let _ = DwmGetWindowAttribute(w, DWMWA_CLOAKED, (&mut cloaked as *mut u32).cast(), 4);
        if cloaked != 0 {
            return None;
        }
        let mut r = RECT::default();
        if DwmGetWindowAttribute(w, DWMWA_EXTENDED_FRAME_BOUNDS, (&mut r as *mut RECT).cast(), size_of::<RECT>() as u32)
            .is_err()
        {
            GetWindowRect(w, &mut r).ok()?;
        }
        (r.right - r.left > 8 && r.bottom - r.top > 8).then_some(r)
    }
}

unsafe fn hide_edges() {
    unsafe {
        for slot in EDGES.iter().chain([&FILL]) {
            if let Some(e) = hwnd(slot) {
                let _ = ShowWindow(e, SW_HIDE);
            }
        }
    }
}

/// Põe (ou atualiza) a borda em volta da janela alvo. Devolve false se ela sumiu.
unsafe fn place_edges() -> bool {
    unsafe {
        let Some(target) = hwnd(&TARGET) else { return false };
        let Some(RECT { left: l, top: t, right: r, bottom: b }) = visible_rect(target) else {
            hide_edges();
            return IsWindow(Some(target)).as_bool(); // minimizada: espera voltar
        };
        // vinheta azul em cima da janela inteira (o clique passa por ela); só redesenha se mudar de tamanho
        if let Some(f) = hwnd(&FILL) {
            let (w, h) = (r - l, b - t);
            let same = FILL_W.load(Ordering::SeqCst) == w && FILL_H.load(Ordering::SeqCst) == h;
            if !same && paint_vignette(f, l, t, w, h) {
                FILL_W.store(w, Ordering::SeqCst);
                FILL_H.store(h, Ordering::SeqCst);
            }
            let _ = SetWindowPos(f, Some(HWND_TOPMOST), l, t, 0, 0, SHOW | SWP_NOSIZE);
        }
        // a borda fica por fora da janela
        let (l, t, r, b) = (l - EDGE, t - EDGE, r + EDGE, b + EDGE);
        let rects = [(l, t, r - l, EDGE), (l, b - EDGE, r - l, EDGE), (l, t, EDGE, b - t), (r - EDGE, t, EDGE, b - t)];
        for (slot, (x, y, w, h)) in EDGES.iter().zip(rects) {
            if let Some(e) = hwnd(slot) {
                let _ = SetWindowPos(e, Some(HWND_TOPMOST), x, y, w, h, SHOW);
            }
        }
        true
    }
}

unsafe fn stop_frame(h: HWND) {
    unsafe {
        TARGET.store(0, Ordering::SeqCst);
        let _ = KillTimer(Some(h), TRACK_TIMER);
        let _ = KillTimer(Some(h), FRAME_TIMER);
        hide_edges();
    }
}

unsafe fn paint(h: HWND) {
    unsafe {
        let mut ps = PAINTSTRUCT::default();
        let dc = BeginPaint(h, &mut ps);
        let bg = CreateSolidBrush(KEY);
        let full = RECT { left: 0, top: 0, right: PW, bottom: PH };
        FillRect(dc, &full, bg);

        let pen = CreatePen(PS_SOLID, 3, BLUE);
        let blue = CreateSolidBrush(BLUE);
        let old_pen = SelectObject(dc, pen.into());
        // anel
        let old_brush = SelectObject(dc, GetStockObject(NULL_BRUSH));
        let _ = Ellipse(dc, TIP - 12, TIP - 12, TIP + 13, TIP + 13);
        // ponto no meio
        SelectObject(dc, blue.into());
        let _ = Ellipse(dc, TIP - 4, TIP - 4, TIP + 5, TIP + 5);
        // etiqueta "Claudios"
        let label = RECT { left: TIP + 12, top: TIP + 6, right: PW - 2, bottom: PH - 2 };
        let _ = RoundRect(dc, label.left, label.top, label.right, label.bottom, 14, 14);
        let font = CreateFontW(
            17, 0, 0, 0, 600, 0, 0, 0,
            DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, 0,
            w!("Segoe UI"),
        );
        let old_font = SelectObject(dc, font.into());
        SetBkMode(dc, TRANSPARENT);
        SetTextColor(dc, WHITE);
        let mut text: Vec<u16> = "Claudios".encode_utf16().collect();
        let mut r = label;
        DrawTextW(dc, &mut text, &mut r, DT_CENTER | DT_VCENTER | DT_SINGLELINE);

        SelectObject(dc, old_font);
        SelectObject(dc, old_brush);
        SelectObject(dc, old_pen);
        let _ = DeleteObject(font.into());
        let _ = DeleteObject(pen.into());
        let _ = DeleteObject(blue.into());
        let _ = DeleteObject(bg.into());
        let _ = EndPaint(h, &ps);
    }
}

unsafe extern "system" fn edge_proc(h: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    unsafe {
        if msg == WM_NCHITTEST {
            return LRESULT(HTTRANSPARENT as isize);
        }
        DefWindowProcW(h, msg, wp, lp)
    }
}

/// A janela do cursor também recebe as mensagens da borda (é a "dona" dos timers).
unsafe extern "system" fn pointer_proc(h: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    unsafe {
        match msg {
            WM_PAINT => {
                paint(h);
                LRESULT(0)
            }
            WM_SHOW_AT => {
                let (x, y) = (wp.0 as isize as i32, lp.0 as i32);
                let _ = SetWindowPos(h, Some(HWND_TOPMOST), x - TIP, y - TIP, 0, 0, SHOW | SWP_NOSIZE);
                SetTimer(Some(h), POINTER_TIMER, POINTER_IDLE_MS, None);
                LRESULT(0)
            }
            WM_FRAME => {
                TARGET.store(wp.0 as isize, Ordering::SeqCst);
                if place_edges() {
                    SetTimer(Some(h), TRACK_TIMER, TRACK_MS, None);
                    SetTimer(Some(h), FRAME_TIMER, FRAME_IDLE_MS, None);
                } else {
                    stop_frame(h);
                }
                LRESULT(0)
            }
            WM_HIDE_FRAME => {
                stop_frame(h);
                LRESULT(0)
            }
            WM_CLEAR => {
                stop_frame(h);
                let _ = KillTimer(Some(h), POINTER_TIMER);
                let _ = ShowWindow(h, SW_HIDE);
                LRESULT(0)
            }
            WM_TIMER => {
                match wp.0 {
                    POINTER_TIMER => {
                        let _ = KillTimer(Some(h), POINTER_TIMER);
                        let _ = ShowWindow(h, SW_HIDE);
                    }
                    TRACK_TIMER => {
                        if !place_edges() {
                            stop_frame(h);
                        }
                    }
                    FRAME_TIMER => stop_frame(h),
                    _ => {}
                }
                LRESULT(0)
            }
            WM_NCHITTEST => LRESULT(HTTRANSPARENT as isize),
            _ => DefWindowProcW(h, msg, wp, lp),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vignette_is_strong_at_edges_and_clear_in_the_middle() {
        let (w, h) = (1200, 800);
        let edge = vignette_alpha(0, h / 2, w, h);
        let corner = vignette_alpha(0, 0, w, h);
        let near = vignette_alpha(30, h / 2, w, h);
        let middle = vignette_alpha(w / 2, h / 2, w, h);
        assert!(edge >= 100, "beirada {edge}");
        assert!(corner >= edge);
        assert!(near < edge && near > middle);
        assert_eq!(middle, 0);
        // simétrica
        assert_eq!(vignette_alpha(0, h / 2, w, h), vignette_alpha(w - 1, h / 2, w, h));
    }

    #[test]
    fn vignette_pixels_are_premultiplied_blue() {
        let px = vignette_pixels(800, 600);
        assert_eq!(px.len(), 800 * 600 * 4);
        let (b, g, r, a) = (px[0], px[1], px[2], px[3]);
        assert!(a > 0 && b <= a && g <= b && r <= g);
        let mid = ((300 * 800 + 400) * 4) as usize;
        assert_eq!(&px[mid..mid + 4], &[0, 0, 0, 0]);
    }
}
