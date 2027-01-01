use gateway_plugin_sdk::{Capability, Manifest, PROTOCOL_VERSION, Stage};
use semver::Version;

#[test]
fn host_manifest_requires_cpr_371_rpc_v9() {
    let manifest = Manifest::from_author_slice(include_bytes!("../../plugin.json")).unwrap();
    assert_eq!(PROTOCOL_VERSION, 9);
    assert_eq!(manifest.manifest_version, 2);
    assert_eq!(manifest.contributes.len(), 5);
    for (capability, version) in [
        (Capability::Management, 2),
        (Capability::Maintenance, 1),
        (Capability::Observer, 2),
        (Capability::Middleware, 7),
        (Capability::Scheduler, 4),
    ] {
        assert_eq!(manifest.contributes[&capability].version, version);
    }
    let middleware = &manifest.contributes[&Capability::Middleware];
    assert_eq!(middleware.stages, [Stage::Attempt]);
    let requirement = manifest.engines.codex_proxy_rs;
    for supported in ["3.71.0", "3.71.0+build.1"] {
        assert!(
            requirement.matches(&Version::parse(supported).unwrap()),
            "{supported}"
        );
    }
    for unsupported in [
        "3.68.0-rc.2",
        "3.68.1",
        "3.69.0-beta.1",
        "3.69.0-rc.3",
        "3.69.1-rc.1",
        "3.69.0",
        "3.70.0-beta.1",
        "3.70.0-rc",
        "3.70.0-rc.1",
        "3.70.0-rc.2",
        "3.70.0-rc.3",
        "3.70.0-rc.4",
        "3.70.0",
        "3.70.0+build.1",
        "3.70.1-rc",
        "3.70.1-rc.0",
        "3.70.1-rc.1",
        "3.70.1-rc.2",
        "3.70.1-rc.10",
        "3.70.1-rc.9999+build.1",
        "3.70.1",
        "3.70.2-rc.1",
        "3.71.0-alpha.1",
        "3.71.0-beta.1",
        "3.71.0-rc.1",
        "3.71.1",
        "3.72.0",
    ] {
        assert!(
            !requirement.matches(&Version::parse(unsupported).unwrap()),
            "{unsupported}"
        );
    }
}
