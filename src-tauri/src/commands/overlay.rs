use tauri::WebviewWindow;

use crate::error::{AppError, AppResult};

/// O mouse está em cima desta janela? Garante que a ilha e o dock fechem mesmo quando o
/// mouse sai rápido demais e a página não recebe o "mouseleave".
#[tauri::command]
pub fn overlay_cursor_inside(window: WebviewWindow) -> bool {
    let (Ok(c), Ok(p), Ok(s)) = (window.cursor_position(), window.outer_position(), window.outer_size()) else {
        return true; // na dúvida, não fecha
    };
    let (x, y) = (c.x as i32, c.y as i32);
    x >= p.x && y >= p.y && x < p.x + s.width as i32 && y < p.y + s.height as i32
}

/// Posiciona e redimensiona a ilha ou o dock numa chamada só (pixels físicos).
/// Fazer as duas coisas juntas evita que a janela "pule" durante as animações.
#[tauri::command]
pub fn place_overlay(window: WebviewWindow, x: i32, y: i32, width: u32, height: u32) -> AppResult<()> {
    if !matches!(window.label(), "island" | "dock") {
        return Err(AppError::Computer("Só a ilha e o dock usam isto.".into()));
    }
    let (width, height) = (width.clamp(1, 4000), height.clamp(1, 4000));
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{SetWindowPos, SWP_NOACTIVATE, SWP_NOOWNERZORDER, SWP_NOZORDER};
        let raw = window.hwnd().map_err(|e| AppError::Computer(e.to_string()))?;
        let hwnd = HWND(raw.0 as _);
        unsafe {
            SetWindowPos(
                hwnd,
                None,
                x,
                y,
                width as i32,
                height as i32,
                SWP_NOACTIVATE | SWP_NOZORDER | SWP_NOOWNERZORDER,
            )
            .map_err(|e| AppError::Computer(e.to_string()))?;
        }
    }
    // Linux (X11): tamanho e posição na mesma passada do GTK, que manda os dois juntos para o
    // servidor gráfico. Em duas chamadas separadas a janela aparecia um instante no lugar errado.
    #[cfg(target_os = "linux")]
    {
        use gtk::prelude::*;
        let scale = window.scale_factor().unwrap_or(1.0).max(0.1);
        let lx = (x as f64 / scale).round() as i32;
        let ly = (y as f64 / scale).round() as i32;
        let lw = (width as f64 / scale).round().max(1.0) as i32;
        let lh = (height as f64 / scale).round().max(1.0) as i32;
        let w = window.clone();
        window
            .run_on_main_thread(move || {
                let Ok(gw) = w.gtk_window() else { return };
                gw.set_size_request(lw, lh);
                gw.resize(lw, lh);
                gw.move_(lx, ly);
                if let Some(gdk) = gw.window() {
                    gdk.move_resize(lx, ly, lw, lh);
                }
            })
            .map_err(|e| AppError::Computer(e.to_string()))?;
    }
    #[cfg(not(any(windows, target_os = "linux")))]
    {
        window
            .set_size(tauri::PhysicalSize::new(width, height))
            .and_then(|_| window.set_position(tauri::PhysicalPosition::new(x, y)))
            .map_err(|e| AppError::Computer(e.to_string()))?;
    }
    Ok(())
}
