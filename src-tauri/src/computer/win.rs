//! Parte do Windows do controle de tela: print, janelas, mouse e teclado (Win32).

use std::thread::sleep;
use std::time::Duration;

use windows::core::{w, BOOL, HSTRING, PCWSTR};
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, POINT, RECT};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS};
use windows::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits, ReleaseDC,
    SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, SRCCOPY,
};
use windows::Win32::System::Threading::{
    GetProcessId, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::HiDpi::{SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2};
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
use windows::Win32::UI::WindowsAndMessaging::*;

use super::Geometry;

pub fn init_dpi() {
    // Pixels reais em todos os monitores, mesmo com zoom do Windows (125%, 150%...).
    unsafe {
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    }
}

pub fn geometry() -> Geometry {
    unsafe {
        Geometry::new(
            GetSystemMetrics(SM_XVIRTUALSCREEN),
            GetSystemMetrics(SM_YVIRTUALSCREEN),
            GetSystemMetrics(SM_CXVIRTUALSCREEN),
            GetSystemMetrics(SM_CYVIRTUALSCREEN),
        )
    }
}

/// Print de todos os monitores, em BGRA de cima para baixo.
pub fn capture(g: &Geometry) -> Result<Vec<u8>, String> {
    unsafe {
        let screen = GetDC(None);
        if screen.is_invalid() {
            return Err("Não consegui acessar a tela.".into());
        }
        let mem = CreateCompatibleDC(Some(screen));
        let bmp = CreateCompatibleBitmap(screen, g.vw, g.vh);
        let old = SelectObject(mem, bmp.into());
        let blit = BitBlt(mem, 0, 0, g.vw, g.vh, Some(screen), g.vx, g.vy, SRCCOPY);
        let mut info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: g.vw,
                biHeight: -g.vh,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut buf = vec![0u8; g.vw as usize * g.vh as usize * 4];
        let lines = GetDIBits(mem, bmp, 0, g.vh as u32, Some(buf.as_mut_ptr().cast()), &mut info, DIB_RGB_COLORS);
        SelectObject(mem, old);
        let _ = DeleteObject(bmp.into());
        let _ = DeleteDC(mem);
        ReleaseDC(None, screen);
        if blit.is_err() || lines == 0 {
            return Err("Não consegui tirar o print da tela.".into());
        }
        Ok(buf)
    }
}

// ---------- Janelas ----------

pub struct WindowInfo {
    pub id: isize,
    pub title: String,
    pub process: String,
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
    pub minimized: bool,
}

unsafe extern "system" fn collect(hwnd: HWND, lp: LPARAM) -> BOOL {
    let v = unsafe { &mut *(lp.0 as *mut Vec<HWND>) };
    v.push(hwnd);
    BOOL(1)
}

fn hwnd_of(id: isize) -> HWND {
    HWND(id as *mut _)
}

fn process_name(pid: u32) -> String {
    unsafe {
        let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return String::new();
        };
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut len);
        let _ = CloseHandle(h);
        if ok.is_err() {
            return String::new();
        }
        let path = String::from_utf16_lossy(&buf[..len as usize]);
        path.rsplit(['\\', '/']).next().unwrap_or("").to_string()
    }
}

/// Janelas que o usuário vê (sem janelas ocultas, de ferramenta ou do próprio Claudios).
pub fn list_windows() -> Vec<WindowInfo> {
    let mut all: Vec<HWND> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut all as *mut _ as isize));
    }
    let me = std::process::id();
    let mut out = Vec::new();
    for h in all {
        unsafe {
            if !IsWindowVisible(h).as_bool() {
                continue;
            }
            let ex = GetWindowLongW(h, GWL_EXSTYLE) as u32;
            if ex & WS_EX_TOOLWINDOW.0 != 0 {
                continue;
            }
            let mut cloaked = 0u32;
            let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, (&mut cloaked as *mut u32).cast(), 4);
            if cloaked != 0 {
                continue;
            }
            let mut buf = [0u16; 512];
            let n = GetWindowTextW(h, &mut buf);
            if n <= 0 {
                continue;
            }
            let title = String::from_utf16_lossy(&buf[..n as usize]);
            if title == "Program Manager" {
                continue;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(h, Some(&mut pid));
            if pid == me {
                continue;
            }
            let mut r = RECT::default();
            if DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, (&mut r as *mut RECT).cast(), size_of::<RECT>() as u32)
                .is_err()
            {
                let _ = GetWindowRect(h, &mut r);
            }
            out.push(WindowInfo {
                id: h.0 as isize,
                title,
                process: process_name(pid),
                left: r.left,
                top: r.top,
                right: r.right,
                bottom: r.bottom,
                minimized: IsIconic(h).as_bool(),
            });
        }
    }
    out
}

/// Janela principal visível de um processo (a maior com título).
pub fn main_window_of(pid: u32) -> Option<isize> {
    let mut all: Vec<HWND> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut all as *mut _ as isize));
    }
    let mut best: Option<(i64, isize)> = None;
    for h in all {
        unsafe {
            let mut p = 0u32;
            GetWindowThreadProcessId(h, Some(&mut p));
            if p != pid || !IsWindowVisible(h).as_bool() || GetWindowTextLengthW(h) == 0 {
                continue;
            }
            let mut r = RECT::default();
            let _ = GetWindowRect(h, &mut r);
            let area = (r.right - r.left) as i64 * (r.bottom - r.top) as i64;
            if best.is_none_or(|(a, _)| area > a) {
                best = Some((area, h.0 as isize));
            }
        }
    }
    best.map(|(_, h)| h)
}

/// Janela de nível mais alto embaixo de um ponto da tela.
pub fn root_window_at(x: i32, y: i32) -> Option<isize> {
    unsafe {
        let h = WindowFromPoint(POINT { x, y });
        if h.is_invalid() {
            return None;
        }
        let root = GetAncestor(h, GA_ROOT);
        (!root.is_invalid()).then_some(root.0 as isize)
    }
}

pub fn foreground_window() -> Option<isize> {
    let h = unsafe { GetForegroundWindow() };
    (!h.is_invalid()).then_some(h.0 as isize)
}

pub fn window_action(id: isize, action: &str) -> Result<(), String> {
    let h = hwnd_of(id);
    unsafe {
        if !IsWindow(Some(h)).as_bool() {
            return Err("Essa janela não existe mais. Chame list_windows de novo.".into());
        }
        match action {
            "focus" => {
                if IsIconic(h).as_bool() {
                    let _ = ShowWindow(h, SW_RESTORE);
                }
                // O Windows só deixa trocar a janela da frente logo depois de uma tecla.
                send(&[key(VK_MENU, false), key(VK_MENU, true)]);
                let _ = SetForegroundWindow(h);
                let _ = BringWindowToTop(h);
                sleep(Duration::from_millis(120));
                if GetForegroundWindow() != h {
                    return Err("O Windows não deixou trazer a janela para frente. Tente clicar nela.".into());
                }
            }
            "minimize" => {
                let _ = ShowWindow(h, SW_MINIMIZE);
            }
            "maximize" => {
                let _ = ShowWindow(h, SW_MAXIMIZE);
            }
            "restore" => {
                let _ = ShowWindow(h, SW_RESTORE);
            }
            "close" => {
                PostMessageW(Some(h), WM_CLOSE, Default::default(), Default::default()).map_err(|e| e.to_string())?;
            }
            other => return Err(format!("Ação desconhecida: {other}")),
        }
    }
    Ok(())
}

fn shell_open(target: &str, args: &str) -> windows::core::Result<Option<u32>> {
    let file = HSTRING::from(target);
    let params = HSTRING::from(args);
    let mut info = SHELLEXECUTEINFOW {
        cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_FLAG_NO_UI,
        lpVerb: w!("open"),
        lpFile: PCWSTR(file.as_ptr()),
        lpParameters: if args.is_empty() { PCWSTR::null() } else { PCWSTR(params.as_ptr()) },
        nShow: SW_SHOWNORMAL.0,
        ..Default::default()
    };
    unsafe {
        ShellExecuteExW(&mut info)?;
        if info.hProcess.is_invalid() {
            return Ok(None);
        }
        let pid = GetProcessId(info.hProcess);
        let _ = CloseHandle(info.hProcess);
        Ok(Some(pid).filter(|p| *p != 0))
    }
}

pub fn open(target: &str, args: &str) -> Result<Option<u32>, String> {
    match shell_open(target, args) {
        Ok(pid) => Ok(pid),
        Err(first) => {
            // "firefox" -> "firefox.exe" (o Windows acha pelo registro de apps instalados).
            let plain = !target.contains(['.', '\\', '/', ':']);
            if plain {
                if let Ok(pid) = shell_open(&format!("{target}.exe"), args) {
                    return Ok(pid);
                }
            }
            Err(format!("Não consegui abrir \"{target}\": {}", first.message()))
        }
    }
}

// ---------- Mouse ----------

fn send(inputs: &[INPUT]) -> bool {
    unsafe { SendInput(inputs, size_of::<INPUT>() as i32) as usize == inputs.len() }
}

fn mouse(flags: MOUSE_EVENT_FLAGS, data: i32) -> INPUT {
    INPUT {
        r#type: INPUT_MOUSE,
        Anonymous: INPUT_0 {
            mi: MOUSEINPUT { dx: 0, dy: 0, mouseData: data as _, dwFlags: flags, time: 0, dwExtraInfo: 0 },
        },
    }
}

fn cursor() -> Option<POINT> {
    let mut p = POINT::default();
    unsafe { GetCursorPos(&mut p).ok().map(|_| p) }
}

fn set_cursor(x: i32, y: i32) -> Result<(), String> {
    unsafe { SetCursorPos(x, y).map_err(|e| format!("Não consegui mover o mouse: {}", e.message())) }
}

pub fn click(x: i32, y: i32, button: &str, count: u32) -> Result<(), String> {
    let (down, up) = match button {
        "right" => (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP),
        "middle" => (MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP),
        _ => (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP),
    };
    let saved = cursor();
    set_cursor(x, y)?;
    sleep(Duration::from_millis(40));
    for _ in 0..count {
        if !send(&[mouse(down, 0)]) {
            return Err("O Windows bloqueou o clique (talvez uma janela de administrador esteja na frente).".into());
        }
        sleep(Duration::from_millis(30));
        send(&[mouse(up, 0)]);
        sleep(Duration::from_millis(60));
    }
    // Devolve o mouse para onde o usuário deixou.
    if let Some(p) = saved {
        sleep(Duration::from_millis(80));
        let _ = set_cursor(p.x, p.y);
    }
    Ok(())
}

pub fn move_mouse(x: i32, y: i32) -> Result<(), String> {
    set_cursor(x, y)
}

pub fn scroll(x: i32, y: i32, dir: &str, amount: i32) -> Result<(), String> {
    let (flag, sign) = match dir {
        "up" => (MOUSEEVENTF_WHEEL, 1),
        "down" => (MOUSEEVENTF_WHEEL, -1),
        "right" => (MOUSEEVENTF_HWHEEL, 1),
        "left" => (MOUSEEVENTF_HWHEEL, -1),
        other => return Err(format!("Direção desconhecida: {other}")),
    };
    let saved = cursor();
    set_cursor(x, y)?;
    sleep(Duration::from_millis(40));
    for _ in 0..amount {
        send(&[mouse(flag, sign * 120)]);
        sleep(Duration::from_millis(25));
    }
    if let Some(p) = saved {
        let _ = set_cursor(p.x, p.y);
    }
    Ok(())
}

pub fn drag(from: (i32, i32), to: (i32, i32)) -> Result<(), String> {
    set_cursor(from.0, from.1)?;
    sleep(Duration::from_millis(40));
    send(&[mouse(MOUSEEVENTF_LEFTDOWN, 0)]);
    let steps = 20;
    for i in 1..=steps {
        let x = from.0 + (to.0 - from.0) * i / steps;
        let y = from.1 + (to.1 - from.1) * i / steps;
        let _ = set_cursor(x, y);
        super::overlay::show_at(x, y);
        sleep(Duration::from_millis(15));
    }
    send(&[mouse(MOUSEEVENTF_LEFTUP, 0)]);
    Ok(())
}

// ---------- Teclado ----------

fn is_extended(vk: VIRTUAL_KEY) -> bool {
    matches!(
        vk,
        VK_LEFT | VK_RIGHT | VK_UP | VK_DOWN | VK_HOME | VK_END | VK_PRIOR | VK_NEXT | VK_INSERT | VK_DELETE
            | VK_LWIN | VK_RWIN | VK_APPS | VK_RCONTROL | VK_RMENU | VK_DIVIDE | VK_NUMLOCK | VK_SNAPSHOT
    )
}

fn key(vk: VIRTUAL_KEY, up: bool) -> INPUT {
    let mut flags = if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) };
    if is_extended(vk) {
        flags |= KEYEVENTF_EXTENDEDKEY;
    }
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, wScan: 0, dwFlags: flags, time: 0, dwExtraInfo: 0 } },
    }
}

fn unicode(unit: u16, up: bool) -> INPUT {
    let flags = if up { KEYEVENTF_UNICODE | KEYEVENTF_KEYUP } else { KEYEVENTF_UNICODE };
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(0), wScan: unit, dwFlags: flags, time: 0, dwExtraInfo: 0 } },
    }
}

pub fn type_text(text: &str) -> Result<(), String> {
    let mut batch: Vec<INPUT> = Vec::new();
    for ch in text.chars() {
        match ch {
            '\r' => continue,
            '\n' => batch.extend([key(VK_RETURN, false), key(VK_RETURN, true)]),
            '\t' => batch.extend([key(VK_TAB, false), key(VK_TAB, true)]),
            c => {
                let mut units = [0u16; 2];
                for u in c.encode_utf16(&mut units) {
                    batch.extend([unicode(*u, false), unicode(*u, true)]);
                }
            }
        }
        if batch.len() >= 40 {
            if !send(&batch) {
                return Err("O Windows bloqueou o teclado (talvez uma janela de administrador esteja na frente).".into());
            }
            batch.clear();
            sleep(Duration::from_millis(10));
        }
    }
    if !batch.is_empty() && !send(&batch) {
        return Err("O Windows bloqueou o teclado (talvez uma janela de administrador esteja na frente).".into());
    }
    Ok(())
}

/// Nome de tecla -> código virtual do Windows. Para símbolos, diz também se precisa de Shift.
fn vk_of(name: &str) -> Option<(VIRTUAL_KEY, bool)> {
    let n = name.trim().to_lowercase();
    let vk = match n.as_str() {
        "ctrl" | "control" => VK_CONTROL,
        "shift" => VK_SHIFT,
        "alt" => VK_MENU,
        "win" | "windows" | "super" | "meta" | "cmd" => VK_LWIN,
        "enter" | "return" => VK_RETURN,
        "tab" => VK_TAB,
        "esc" | "escape" => VK_ESCAPE,
        "space" | "espaço" => VK_SPACE,
        "backspace" => VK_BACK,
        "delete" | "del" => VK_DELETE,
        "insert" | "ins" => VK_INSERT,
        "home" => VK_HOME,
        "end" => VK_END,
        "pageup" | "pgup" => VK_PRIOR,
        "pagedown" | "pgdn" => VK_NEXT,
        "up" => VK_UP,
        "down" => VK_DOWN,
        "left" => VK_LEFT,
        "right" => VK_RIGHT,
        "capslock" => VK_CAPITAL,
        "printscreen" | "prtsc" => VK_SNAPSHOT,
        "menu" | "apps" => VK_APPS,
        _ => {
            if let Some(f) = n.strip_prefix('f').and_then(|d| d.parse::<u16>().ok()).filter(|d| (1..=24).contains(d)) {
                return Some((VIRTUAL_KEY(VK_F1.0 + f - 1), false));
            }
            let mut chars = n.chars();
            let (Some(c), None) = (chars.next(), chars.next()) else { return None };
            if c.is_ascii_alphanumeric() {
                return Some((VIRTUAL_KEY(c.to_ascii_uppercase() as u16), false));
            }
            let mut buf = [0u16; 2];
            let units = c.encode_utf16(&mut buf);
            if units.len() != 1 {
                return None;
            }
            let r = unsafe { VkKeyScanW(units[0]) };
            if r == -1 {
                return None;
            }
            let shift = (r >> 8) & 1 == 1;
            return Some((VIRTUAL_KEY((r & 0xff) as u16), shift));
        }
    };
    Some((vk, false))
}

pub fn press_keys(combo: &str) -> Result<(), String> {
    // "+" sozinho ou no fim ("ctrl++") é a própria tecla +.
    let mut parts: Vec<String> = combo.split('+').map(|s| s.trim().to_string()).collect();
    if combo.trim().ends_with('+') {
        parts.retain(|p| !p.is_empty());
        parts.push("+".into());
    }
    let mut vks = Vec::new();
    for p in parts.iter().filter(|p| !p.is_empty()) {
        let (vk, shift) = vk_of(p).ok_or_else(|| format!("Tecla desconhecida: \"{p}\""))?;
        if shift && !vks.contains(&VK_SHIFT) {
            vks.push(VK_SHIFT);
        }
        vks.push(vk);
    }
    if vks.is_empty() {
        return Err("Nenhuma tecla informada.".into());
    }
    let mut inputs: Vec<INPUT> = vks.iter().map(|v| key(*v, false)).collect();
    inputs.extend(vks.iter().rev().map(|v| key(*v, true)));
    if !send(&inputs) {
        return Err("O Windows bloqueou o teclado (talvez uma janela de administrador esteja na frente).".into());
    }
    Ok(())
}
