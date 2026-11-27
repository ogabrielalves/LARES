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
    #[cfg(not(windows))]
    {
        window
            .set_size(tauri::PhysicalSize::new(width, height))
            .and_then(|_| window.set_position(tauri::PhysicalPosition::new(x, y)))
            .map_err(|e| AppError::Computer(e.to_string()))?;
    }
    Ok(())
}
