//! 带版本号的本地图片磁盘缓存，仅允许在阻塞工作线程中调用。
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{fs, io, path::PathBuf, sync::Mutex, time::SystemTime};

pub const MAX_ASSET_BYTES: usize = 4 * 1024 * 1024;

#[derive(Clone)]
pub struct DiskGameAsset {
    pub content_type: String,
    pub body: Vec<u8>,
}

#[derive(Serialize, Deserialize)]
struct AssetHeader {
    path: String,
    content_type: String,
}

#[derive(Serialize, Deserialize)]
struct VersionRegistry {
    version: String,
    updated_at: u64,
}

pub struct GameAssetDiskCache {
    root: PathBuf,
    pub epoch: u64,
}

pub fn valid_game_version(version: &str) -> bool {
    let parts: Vec<_> = version.split('.').collect();
    version.len() <= 48
        && parts.len() >= 2
        && parts.len() <= 5
        && parts.iter().all(|part| {
            !part.is_empty() && part.len() <= 10 && part.bytes().all(|b| b.is_ascii_digit())
        })
}

fn version_order(version: &str) -> Vec<u64> {
    version
        .split('.')
        .filter_map(|part| part.parse().ok())
        .collect()
}

fn category(path: &str) -> &'static str {
    let path = path.to_ascii_lowercase();
    if path.contains("augment") {
        "augments"
    } else if path.contains("perk") {
        "perks"
    } else if path.contains("summoner") || path.contains("/spells/") {
        "spells"
    } else if path.contains("item") {
        "items"
    } else if path.contains("champion") {
        "champions"
    } else {
        "other"
    }
}

impl GameAssetDiskCache {
    pub fn new(root: PathBuf) -> Self {
        Self { root, epoch: 0 }
    }

    fn file(&self, version: &str, path: &str) -> Option<PathBuf> {
        if !valid_game_version(version) {
            return None;
        }
        let hash = format!("{:x}", Sha256::digest(path.as_bytes()));
        Some(
            self.root
                .join(version)
                .join(category(path))
                .join(format!("{hash}.asset")),
        )
    }

    pub fn read(&self, version: &str, path: &str) -> Option<DiskGameAsset> {
        let file = self.file(version, path)?;
        let length = fs::metadata(&file).ok()?.len();
        if length > (MAX_ASSET_BYTES + 4096) as u64 {
            return None;
        }
        let bytes = fs::read(file).ok()?;
        let header_end = bytes.iter().position(|b| *b == b'\n')?;
        let header: AssetHeader = serde_json::from_slice(&bytes[..header_end]).ok()?;
        if header.path != path || !header.content_type.starts_with("image/") {
            return None;
        }
        let body = bytes[header_end + 1..].to_vec();
        if body.is_empty() || body.len() > MAX_ASSET_BYTES {
            return None;
        }
        Some(DiskGameAsset {
            content_type: header.content_type,
            body,
        })
    }

    pub fn write(
        &self,
        epoch: u64,
        version: &str,
        path: &str,
        asset: &DiskGameAsset,
    ) -> io::Result<()> {
        if epoch != self.epoch
            || asset.body.is_empty()
            || asset.body.len() > MAX_ASSET_BYTES
            || !asset.content_type.starts_with("image/")
        {
            return Ok(());
        }
        let Some(file) = self.file(version, path) else {
            return Ok(());
        };
        let parent = file
            .parent()
            .ok_or_else(|| io::Error::other("invalid cache path"))?;
        fs::create_dir_all(parent)?;
        let mut bytes = serde_json::to_vec(&AssetHeader {
            path: path.to_owned(),
            content_type: asset.content_type.clone(),
        })?;
        bytes.push(b'\n');
        bytes.extend_from_slice(&asset.body);
        // 所有缓存操作共享同一工作互斥锁；通过单次重命名原子发布
        // 完整条目，确保崩溃或半写入文件不会被当作图片读取。
        let partial = file.with_extension("partial");
        fs::write(&partial, bytes)?;
        if file.exists() {
            fs::remove_file(&file)?;
        }
        fs::rename(partial, file)?;
        let registry = VersionRegistry {
            version: version.to_owned(),
            updated_at: SystemTime::now()
                .duration_since(SystemTime::UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs(),
        };
        fs::write(
            self.root.join(version).join("registry.json"),
            serde_json::to_vec(&registry)?,
        )?;
        self.gc()?;
        Ok(())
    }

    fn versions(&self) -> Vec<String> {
        let Ok(entries) = fs::read_dir(&self.root) else {
            return vec![];
        };
        let mut versions: Vec<_> = entries
            .filter_map(Result::ok)
            .filter(|entry| {
                entry
                    .file_type()
                    .is_ok_and(|kind| kind.is_dir() && !kind.is_symlink())
            })
            .filter_map(|entry| entry.file_name().into_string().ok())
            .filter(|version| valid_game_version(version))
            .collect();
        versions.sort_by_key(|version| std::cmp::Reverse(version_order(version)));
        versions
    }

    pub fn latest_version(&self) -> Option<String> {
        self.versions().into_iter().next()
    }

    pub fn gc(&self) -> io::Result<()> {
        for old in self.versions().into_iter().skip(2) {
            fs::remove_dir_all(self.root.join(old))?;
        }
        Ok(())
    }

    pub fn clear(&mut self) -> io::Result<()> {
        self.epoch += 1;
        if self.root.exists() {
            fs::remove_dir_all(&self.root)?;
        }
        Ok(())
    }
}

pub type SharedGameAssetDiskCache = std::sync::Arc<Mutex<GameAssetDiskCache>>;

#[cfg(test)]
mod tests {
    use super::*;
    fn cache() -> GameAssetDiskCache {
        GameAssetDiskCache::new(
            std::env::temp_dir().join(format!("leaguerift-assets-test-{}", uuid::Uuid::new_v4())),
        )
    }
    fn image() -> DiskGameAsset {
        DiskGameAsset {
            content_type: "image/png".into(),
            body: vec![1, 2, 3],
        }
    }

    #[test]
    fn disk_hit_is_case_sensitive_and_version_isolated() {
        let mut cache = cache();
        cache.write(0, "26.19", "/ASSETS/A.png", &image()).unwrap();
        assert_eq!(
            cache.read("26.19", "/ASSETS/A.png").unwrap().body,
            vec![1, 2, 3]
        );
        assert!(cache.read("26.20", "/ASSETS/A.png").is_none());
        assert!(cache.read("26.19", "/assets/a.png").is_none());
        cache.clear().unwrap();
    }
    #[test]
    fn keeps_two_newest_versions_and_clear_rejects_pending_writes() {
        let mut cache = cache();
        for version in ["26.9", "26.10", "26.11"] {
            cache.write(0, version, "/a.png", &image()).unwrap();
        }
        assert!(cache.read("26.9", "/a.png").is_none());
        assert_eq!(cache.latest_version().as_deref(), Some("26.11"));
        cache.clear().unwrap();
        cache.write(0, "26.11", "/a.png", &image()).unwrap();
        assert!(cache.read("26.11", "/a.png").is_none());
    }
    #[test]
    fn rejects_unknown_versions_and_non_images() {
        let mut cache = cache();
        for version in ["latest", "builtin", "../26.19", "26/19", "", "26."] {
            assert!(!valid_game_version(version));
            cache.write(0, version, "/a.png", &image()).unwrap();
        }
        let text = DiskGameAsset {
            content_type: "text/html".into(),
            body: b"error".to_vec(),
        };
        cache.write(0, "26.19", "/a.png", &text).unwrap();
        assert!(cache.read("26.19", "/a.png").is_none());
        cache.clear().unwrap();
    }
}
