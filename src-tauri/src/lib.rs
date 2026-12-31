pub mod ai;
pub mod android;
pub mod antigravity;
pub mod collab;
pub mod discord_rpc;
pub mod experimental;
pub mod extensions;
pub mod fs_ops;
pub mod git;
pub mod github;
pub mod java;
pub mod knowledge;
pub mod linux;
pub mod lsp;
pub mod mcp;
pub mod proxy;
pub mod python;
pub mod rt;
#[cfg(feature = "server")]
pub mod server_security;
pub mod settings;
pub mod terminal;
pub mod updater;
pub mod web_server;

use ai::AiState;
use android::AndroidRunState;
use collab::CollabState;
use discord_rpc::DiscordRpcState;
use experimental::ExperimentalRuntimeState;
use github::GithubState;
use java::JavaRunState;
use linux::LinuxState;
use lsp::LspState;
use mcp::McpState;
use proxy::ProxyState;
use python::PythonRunState;
use terminal::PtyState;
use web_server::WebServerState;

#[cfg(feature = "server")]
pub fn init_headless_app(
    data_dir: std::path::PathBuf,
    default_workspace: Option<std::path::PathBuf>,
) -> crate::rt::AppHandle {
    use crate::rt::Manager;
    let app = crate::rt::AppHandle::new(data_dir, default_workspace);
    app.manage(PtyState::new());
    app.manage(LspState::new());
    app.manage(AiState::new());
    app.manage(McpState::new());
    app.manage(ProxyState::new());
    app.manage(CollabState::new());
    app.manage(JavaRunState::new());
    app.manage(PythonRunState::new());
    app.manage(AndroidRunState::new());
    app.manage(GithubState::new());
    app.manage(WebServerState::new());
    app.manage(LinuxState::new());
    app.manage(ExperimentalRuntimeState::new());
    app.manage(DiscordRpcState::new());
    app
}

#[cfg(feature = "desktop")]
#[tauri::command]
fn webview_set_zoom(window: tauri::WebviewWindow, scale: f64) -> Result<(), String> {
    let clamped = scale.clamp(0.5, 2.5);
    #[cfg(not(target_os = "android"))]
    {
        window.set_zoom(clamped).map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "android")]
    let _ = (window, clamped);
    Ok(())
}

#[cfg(feature = "desktop")]
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(PtyState::new())
        .manage(LspState::new())
        .manage(AiState::new())
        .manage(McpState::new())
        .manage(ProxyState::new())
        .manage(CollabState::new())
        .manage(JavaRunState::new())
        .manage(PythonRunState::new())
        .manage(AndroidRunState::new())
        .manage(GithubState::new())
        .manage(WebServerState::new())
        .manage(LinuxState::new())
        .manage(ExperimentalRuntimeState::new())
        .manage(DiscordRpcState::new())
        .invoke_handler(tauri::generate_handler![
            fs_ops::list_directory,
            fs_ops::read_file_content,
            fs_ops::write_file_content,
            fs_ops::create_file,
            fs_ops::create_directory,
            fs_ops::rename_entry,
            fs_ops::move_entry,
            fs_ops::delete_entry,
            fs_ops::list_workspace_files,
            fs_ops::list_workspace_dirs,
            fs_ops::validate_directory_path,
            fs_ops::search_in_workspace,
            fs_ops::read_image_data_url,
            fs_ops::is_mobile_platform,
            fs_ops::get_mobile_projects_root,
            fs_ops::list_mobile_projects,
            fs_ops::create_mobile_project,
            terminal::pty_spawn,
            terminal::pty_write,
            terminal::pty_resize,
            terminal::pty_kill,
            git::git_status,
            git::git_diff,
            git::git_stage,
            git::git_unstage,
            git::git_stage_all,
            git::git_discard,
            git::git_commit,
            git::git_init,
            git::git_pull,
            git::git_push,
            lsp::lsp_start,
            lsp::lsp_stop,
            lsp::lsp_status,
            lsp::lsp_notify,
            lsp::lsp_request,
            settings::get_settings_path,
            settings::load_settings_json,
            settings::save_settings_json,
            ai::ai_chat_stream,
            ai::ai_chat_cancel,
            ai::ai_complete_fim,
            ai::ai_list_models,
            ai::ai_web_search,
            ai::ai_fetch_webpage,
            ai::ai_run_command,
            antigravity::agy_get_status,
            antigravity::agy_login,
            antigravity::agy_logout,
            antigravity::agy_list_models,
            mcp::mcp_connect,
            mcp::mcp_disconnect,
            mcp::mcp_list_servers,
            mcp::mcp_call_tool,
            mcp::mcp_read_resource,
            java::java_inspect_project,
            java::java_create_project,
            java::java_run_action,
            java::java_stop_run,
            java::java_decompile_supported,
            java::java_decompile_jar,
            python::python_inspect_project,
            python::python_create_project,
            python::python_run_action,
            python::python_stop_run,
            android::android_inspect_project,
            android::android_create_project,
            android::android_run_action,
            android::android_stop_run,
            proxy::proxy_apply_config,
            proxy::proxy_test_connection,
            collab::collab_status,
            collab::collab_stop,
            collab::collab_host_start,
            collab::collab_host_update_acl,
            collab::collab_join,
            collab::collab_request_file,
            collab::collab_send_doc_update,
            collab::collab_send_presence,
            collab::collab_send_chat,
            collab::collab_create_file,
            collab::collab_create_dir,
            collab::collab_rename_entry,
            collab::collab_move_entry,
            collab::collab_delete_entry,
            collab::collab_refresh_workspace,
            collab::browser_fetch_preview,
            updater::updater_current_version,
            updater::updater_check_github,
            updater::updater_download_and_install,
            github::github_auth_status,
            github::github_login_pat,
            github::github_import_gh_cli,
            github::github_auto_connect,
            github::github_device_start,
            github::github_device_poll,
            github::github_logout,
            github::github_list_repos,
            github::github_create_repo,
            github::github_delete_repo,
            github::github_clone_repo,
            github::github_pull_repo,
            github::github_push_repo,
            github::github_publish_workspace,
            github::github_create_issue,
            github::github_create_pull_request,
            github::github_read_remote_file,
            github::github_write_remote_file,
            web_server::web_server_is_supported,
            web_server::web_server_status,
            web_server::web_server_start,
            web_server::web_server_stop,
            linux::linux_is_supported,
            linux::linux_status,
            linux::linux_install,
            linux::linux_remove,
            linux::linux_save_config,
            linux::linux_exec,
            linux::linux_stop_exec,
            linux::linux_list_running,
            linux::linux_diagnostics,
            linux::linux_bootstrap_dev,
            linux::linux_apt_clean,
            linux::linux_list_fs,
            linux::linux_create_entry,
            linux::linux_delete_entry,
            extensions::ext_list,
            extensions::ext_install_bundle,
            extensions::ext_create_template,
            extensions::ext_import_package,
            extensions::ext_set_enabled,
            extensions::ext_uninstall,
            knowledge::kb_list,
            knowledge::kb_upsert,
            knowledge::kb_delete,
            knowledge::kb_search,
            knowledge::kb_import_file,
            experimental::exp_detect_workspace_mode,
            experimental::exp_analyze_project_graph,
            experimental::exp_export_obsidian_canvas,
            experimental::exp_runtime_start,
            experimental::exp_runtime_stop,
            experimental::exp_runtime_clear,
            experimental::exp_runtime_emit_demo,
            experimental::exp_runtime_poll,
            discord_rpc::discord_rpc_update,
            discord_rpc::discord_rpc_status,
            discord_rpc::discord_rpc_reconnect,
            webview_set_zoom,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Velox IDE");
}
