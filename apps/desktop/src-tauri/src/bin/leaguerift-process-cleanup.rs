#![cfg_attr(not(windows), allow(dead_code))]

#[cfg(windows)]
mod windows_cleanup {
    use std::time::{Duration, Instant};

    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, HANDLE, WAIT_OBJECT_0};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
        TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::Threading::{
        OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE,
        QueryFullProcessImageNameW, TerminateProcess, WaitForSingleObject,
    };

    const ERROR_INVALID_PARAMETER: u32 = 87;
    const PROCESS_WAIT_MS: u32 = 1_000;
    const CLEANUP_DEADLINE: Duration = Duration::from_secs(8);

    struct OwnedHandle(HANDLE);

    impl Drop for OwnedHandle {
        fn drop(&mut self) {
            unsafe {
                CloseHandle(self.0);
            }
        }
    }

    fn normalized_path(value: &str) -> String {
        let mut path = value.replace('/', "\\");
        if let Some(without_prefix) = path.strip_prefix("\\\\?\\") {
            path = without_prefix.to_owned();
        }
        path.trim_end_matches('\\').to_ascii_lowercase()
    }

    fn process_image_path(process: HANDLE) -> Result<String, u32> {
        let mut buffer = vec![0u16; 32_768];
        let mut length = buffer.len() as u32;
        let succeeded =
            unsafe { QueryFullProcessImageNameW(process, 0, buffer.as_mut_ptr(), &mut length) };
        if succeeded == 0 {
            return Err(unsafe { GetLastError() });
        }
        Ok(String::from_utf16_lossy(&buffer[..length as usize]))
    }

    fn is_exited(process: HANDLE) -> bool {
        unsafe { WaitForSingleObject(process, 0) == WAIT_OBJECT_0 }
    }

    fn terminate_exact_target(pid: u32, expected_path: &str) -> Result<bool, u32> {
        let raw = unsafe {
            OpenProcess(
                PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE,
                0,
                pid,
            )
        };
        if raw.is_null() {
            let error = unsafe { GetLastError() };
            return if error == ERROR_INVALID_PARAMETER {
                Ok(false)
            } else {
                Err(error)
            };
        }
        let process = OwnedHandle(raw);

        let actual_path = match process_image_path(process.0) {
            Ok(path) => path,
            Err(_) if is_exited(process.0) => return Ok(false),
            Err(error) => return Err(error),
        };
        if normalized_path(&actual_path) != expected_path {
            return Ok(false);
        }

        drop(process);
        let raw = unsafe {
            OpenProcess(
                PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE | PROCESS_SYNCHRONIZE,
                0,
                pid,
            )
        };
        if raw.is_null() {
            let error = unsafe { GetLastError() };
            return if error == ERROR_INVALID_PARAMETER {
                Ok(false)
            } else {
                Err(error)
            };
        }
        let process = OwnedHandle(raw);
        let actual_path = match process_image_path(process.0) {
            Ok(path) => path,
            Err(_) if is_exited(process.0) => return Ok(false),
            Err(error) => return Err(error),
        };
        if normalized_path(&actual_path) != expected_path {
            return Ok(false);
        }

        if unsafe { TerminateProcess(process.0, 0x4c52) } == 0 {
            let error = unsafe { GetLastError() };
            return if is_exited(process.0) {
                Ok(false)
            } else {
                Err(error)
            };
        }
        let wait = unsafe { WaitForSingleObject(process.0, PROCESS_WAIT_MS) };
        if wait == WAIT_OBJECT_0 {
            Ok(true)
        } else {
            Err(if wait == 0x102 {
                1460 // ERROR_TIMEOUT（等待超时）
            } else {
                unsafe { GetLastError() }
            })
        }
    }

    fn clean_processes(expected_path: &str) -> Result<(), u32> {
        let started = Instant::now();
        while started.elapsed() < CLEANUP_DEADLINE {
            let snapshot = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
            if snapshot as isize == -1 {
                return Err(unsafe { GetLastError() });
            }
            let snapshot = OwnedHandle(snapshot);
            let mut entry: PROCESSENTRY32W = unsafe { std::mem::zeroed() };
            entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;

            let mut found_target = false;
            let mut has_process = unsafe { Process32FirstW(snapshot.0, &mut entry) } != 0;
            while has_process {
                let executable = String::from_utf16_lossy(
                    &entry.szExeFile[..entry
                        .szExeFile
                        .iter()
                        .position(|unit| *unit == 0)
                        .unwrap_or(entry.szExeFile.len())],
                );
                if executable.eq_ignore_ascii_case("node.exe") {
                    found_target |= terminate_exact_target(entry.th32ProcessID, expected_path)?;
                }
                has_process = unsafe { Process32NextW(snapshot.0, &mut entry) } != 0;
            }

            if !found_target {
                return Ok(());
            }
        }
        Err(1460)
    }

    pub fn run() -> i32 {
        let Some(value) = std::env::var_os("LEAGUERIFT_NODE_PATH") else {
            return 2;
        };
        let target = value.to_string_lossy();
        if !std::path::Path::new(target.as_ref()).is_absolute()
            || !target
                .rsplit(['\\', '/'])
                .next()
                .is_some_and(|name| name.eq_ignore_ascii_case("node.exe"))
        {
            return 2;
        }
        let expected_path = normalized_path(&target);
        match clean_processes(&expected_path) {
            Ok(()) => 0,
            Err(_) => 5,
        }
    }
}

fn main() {
    #[cfg(windows)]
    std::process::exit(windows_cleanup::run());

    #[cfg(not(windows))]
    std::process::exit(2);
}
