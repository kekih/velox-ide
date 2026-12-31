#[cfg(feature = "desktop")]
pub use tauri::{async_runtime, AppHandle, Emitter, Listener, Manager, State};

#[cfg(not(feature = "desktop"))]
mod headless {
    use serde::Serialize;
    use std::any::{Any, TypeId};
    use std::collections::HashMap;
    use std::ops::Deref;
    use std::path::PathBuf;
    use std::sync::{Arc, RwLock};

    #[derive(Copy)]
    pub struct State<'a, T: Send + Sync + 'static>(&'a T);

    impl<'a, T: Send + Sync + 'static> Clone for State<'a, T> {
        fn clone(&self) -> Self {
            Self(self.0)
        }
    }

    impl<'a, T: Send + Sync + 'static> Deref for State<'a, T> {
        type Target = T;
        fn deref(&self) -> &Self::Target {
            self.0
        }
    }

    pub struct Event {
        payload: String,
    }

    impl Event {
        pub fn payload(&self) -> &str {
            &self.payload
        }
    }

    type EventHandler = Arc<dyn Fn(Event) + Send + Sync>;

    struct AppInner {
        data_dir: PathBuf,
        default_workspace: Option<PathBuf>,
        states: RwLock<HashMap<TypeId, Arc<dyn Any + Send + Sync>>>,
        listeners: RwLock<HashMap<String, Vec<EventHandler>>>,
    }

    #[derive(Clone)]
    pub struct AppHandle {
        inner: Arc<AppInner>,
    }

    impl AppHandle {
        pub fn new(data_dir: PathBuf, default_workspace: Option<PathBuf>) -> Self {
            let _ = std::fs::create_dir_all(&data_dir);
            Self {
                inner: Arc::new(AppInner {
                    data_dir,
                    default_workspace,
                    states: RwLock::new(HashMap::new()),
                    listeners: RwLock::new(HashMap::new()),
                }),
            }
        }

        pub fn default_workspace(&self) -> Option<&PathBuf> {
            self.inner.default_workspace.as_ref()
        }

        pub fn exit(&self, code: i32) -> ! {
            std::process::exit(code)
        }
    }

    pub struct PathResolver {
        data_dir: PathBuf,
    }

    impl PathResolver {
        pub fn app_data_dir(&self) -> Result<PathBuf, String> {
            Ok(self.data_dir.clone())
        }

        pub fn app_cache_dir(&self) -> Result<PathBuf, String> {
            let cache = self.data_dir.join("cache");
            let _ = std::fs::create_dir_all(&cache);
            Ok(cache)
        }
    }

    pub trait Emitter {
        fn emit<S: Serialize>(&self, event: &str, payload: S) -> Result<(), String>;
    }

    impl Emitter for AppHandle {
        fn emit<S: Serialize>(&self, event: &str, payload: S) -> Result<(), String> {
            let serialized = serde_json::to_string(&payload)
                .map_err(|e| format!("Failed serializing event '{event}': {e}"))?;
            let handlers = self
                .inner
                .listeners
                .read()
                .ok()
                .and_then(|map| map.get(event).cloned())
                .unwrap_or_default();
            for h in handlers {
                h(Event {
                    payload: serialized.clone(),
                });
            }
            Ok(())
        }
    }

    pub trait Listener {
        fn listen<F>(&self, event: &str, handler: F) -> u64
        where
            F: Fn(Event) + Send + Sync + 'static;
    }

    impl Listener for AppHandle {
        fn listen<F>(&self, event: &str, handler: F) -> u64
        where
            F: Fn(Event) + Send + Sync + 'static,
        {
            if let Ok(mut map) = self.inner.listeners.write() {
                let entry = map.entry(event.to_string()).or_default();
                entry.push(Arc::new(handler));
                return entry.len() as u64;
            }
            0
        }
    }

    pub trait Manager {
        fn manage<T: Send + Sync + 'static>(&self, state: T) -> bool;
        fn state<T: Send + Sync + 'static>(&self) -> State<'_, T>;
        fn try_state<T: Send + Sync + 'static>(&self) -> Option<State<'_, T>>;
        fn path(&self) -> PathResolver;
    }

    impl Manager for AppHandle {
        fn manage<T: Send + Sync + 'static>(&self, state: T) -> bool {
            let tid = TypeId::of::<T>();
            if let Ok(mut map) = self.inner.states.write() {
                map.insert(tid, Arc::new(state));
                return true;
            }
            false
        }

        fn state<T: Send + Sync + 'static>(&self) -> State<'_, T> {
            self.try_state::<T>()
                .unwrap_or_else(|| panic!("Managed state missing for {:?}", std::any::type_name::<T>()))
        }

        fn try_state<T: Send + Sync + 'static>(&self) -> Option<State<'_, T>> {
            let tid = TypeId::of::<T>();
            let map = self.inner.states.read().ok()?;
            let arc = map.get(&tid)?;
            let any_ref: &dyn Any = arc.as_ref();
            let concrete = any_ref.downcast_ref::<T>()?;
            let ptr = concrete as *const T;
            // SAFETY: Arc<dyn Any> stays pinned inside AppHandle::inner.states for AppHandle's lifetime.
            Some(State(unsafe { &*ptr }))
        }

        fn path(&self) -> PathResolver {
            PathResolver {
                data_dir: self.inner.data_dir.clone(),
            }
        }
    }

    pub mod async_runtime {
        use std::future::Future;
        use tokio::task::JoinHandle;

        pub fn spawn<F>(future: F) -> JoinHandle<F::Output>
        where
            F: Future + Send + 'static,
            F::Output: Send + 'static,
        {
            tokio::spawn(future)
        }

        pub fn spawn_blocking<F, R>(f: F) -> JoinHandle<R>
        where
            F: FnOnce() -> R + Send + 'static,
            R: Send + 'static,
        {
            tokio::task::spawn_blocking(f)
        }
    }
}

#[cfg(not(feature = "desktop"))]
pub use headless::{async_runtime, AppHandle, Emitter, Listener, Manager, State};
