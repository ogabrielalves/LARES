//! Windows: coloca o app (e todos os processos filhos, como o `claude` e o que ele abre)
//! num Job Object com KILL_ON_JOB_CLOSE. Se o app fechar ou travar, o Windows mata tudo.

#[cfg(windows)]
pub fn init() {
    use win32job::Job;

    let Ok(job) = Job::create() else { return };
    let Ok(mut info) = job.query_extended_limit_info() else { return };
    info.limit_kill_on_job_close();
    if job.set_extended_limit_info(&info).is_err() {
        return;
    }
    if job.assign_current_process().is_err() {
        return;
    }
    // O handle precisa ficar aberto até o processo morrer.
    std::mem::forget(job);
}

#[cfg(not(windows))]
pub fn init() {}
