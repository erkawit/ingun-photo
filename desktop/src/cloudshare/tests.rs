use super::*;

fn temp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("cs-{name}-{}", random(4)));
    fs::create_dir_all(&d).unwrap();
    d
}

#[test]
fn check_code_is_four_digits_and_the_same_on_both_sides() {
    let c = check_code(&"a".repeat(64), "n1", "n2", "t");
    assert_eq!(c.len(), 4);
    assert_eq!(c, check_code(&"a".repeat(64), "n1", "n2", "t"));
    assert_ne!(c, check_code(&"a".repeat(64), "n1", "n3", "t"));
}

#[test]
fn paths_stay_inside_the_session() {
    let root = Path::new("/tmp/session");
    assert_eq!(resolve(root, "/a/b.jpg"), Some(root.join("a").join("b.jpg")));
    assert_eq!(resolve(root, "/"), Some(root.to_path_buf()));
    for bad in ["/../x", "/a/../../x", "/./x", "/a\\..\\x", "/c:x", "/a\u{0}b"] {
        assert_eq!(resolve(root, bad), None, "{bad}");
    }
}

#[test]
fn names_that_came_twice_get_a_number() {
    let names = unique_names(&["/a/IMG_1.jpg".into(), "/b/IMG_1.jpg".into(), "/c/img_1.JPG".into(), "/d/notes".into()]);
    assert_eq!(names, ["IMG_1.jpg", "IMG_1 (2).jpg", "img_1 (3).JPG", "notes"]);
}

#[test]
fn announcements_are_read_as_explorer_writes_them() {
    let fp = "0123456789abcdef".repeat(4);
    let d = Device::parse(&json!({"app": "ingun", "v": 1, "id": fp, "name": "Phone\u{202e}", "os": "android", "port": 4000, "ips": ["192.168.1.5", "nonsense"], "host": 2})).unwrap();
    assert_eq!((d.name.as_str(), d.port, d.addresses.len()), ("Phone", 4000, 1));
    assert!(Device::parse(&json!({"app": "ingun", "v": 2, "id": fp, "name": "x", "port": 4000})).is_none());
    assert!(Device::parse(&json!({"app": "ingun", "v": 1, "id": "short", "name": "x", "port": 4000})).is_none());
}

/// The whole way, on this computer: an offer, the answer, the files, and where they end up.
#[test]
fn files_arrive_after_the_offer_is_accepted() {
    let inbox = temp("inbox").join("CloudShare");
    // SAFETY: the only test that sets these, before anything reads them.
    unsafe {
        std::env::set_var("INGUN_CLOUDSHARE", &inbox);
    }
    start().unwrap();
    let (port, fingerprint) = {
        let s = state();
        (s.port, s.id.as_ref().unwrap().fingerprint.clone())
    };
    let out = temp("out");
    let (a, b) = (out.join("ภาพ แรก.jpg"), temp("out2").join("ภาพ แรก.jpg"));
    fs::write(&a, vec![7u8; 700_000]).unwrap();
    fs::write(&b, b"second").unwrap();
    let me = Device { fingerprint, name: "Here".into(), system: "linux".into(), port, addresses: vec!["127.0.0.1".into()], seen: Instant::now() };

    // The person on this side accepts.
    let accept = std::thread::spawn(|| {
        for _ in 0..200 {
            std::thread::sleep(Duration::from_millis(50));
            let id = state().open.as_ref().map(|o| (o.id.clone(), o.code.clone(), o.from.clone(), o.count));
            if let Some((id, code, from, count)) = id {
                call(&json!({"do": "answer", "id": id, "yes": true})).unwrap();
                return Some((code, from, count));
            }
        }
        None
    });
    let went = offer_and_send(&me, "Sender", &[a.clone(), b.clone()], 700_006, &AtomicBool::new(false));
    let (code, from, count) = accept.join().unwrap().expect("an offer");
    assert!(matches!(went, Ok(2)), "sending failed");
    assert_eq!((code.len(), from.as_str(), count), (4, "Sender", 2));
    let mut got: Vec<String> = fs::read_dir(&inbox).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    got.sort();
    assert_eq!(got, ["ภาพ แรก (2).jpg", "ภาพ แรก.jpg"]);
    assert_eq!(fs::read(inbox.join("ภาพ แรก.jpg")).unwrap().len(), 700_000);
    assert!(state().sessions.is_empty());

    // A wrong key is turned away, and so is a declined offer.
    let refuse = std::thread::spawn(|| {
        for _ in 0..200 {
            std::thread::sleep(Duration::from_millis(50));
            let id = state().open.as_ref().map(|o| o.id.clone());
            if let Some(id) = id {
                call(&json!({"do": "answer", "id": id, "yes": false})).unwrap();
                return;
            }
        }
    });
    let went = offer_and_send(&me, "Sender", &[a], 700_000, &AtomicBool::new(false));
    refuse.join().unwrap();
    assert!(matches!(went, Err(Stop::Declined)));
    stop();
}

/// With IngUn Explorer's own code on the other side; run by hand with `cargo test --features testing interop --
/// --ignored`. CS_PEER is "address port fingerprint" of an Explorer that accepts.
#[test]
#[ignore = "needs IngUn Explorer running"]
fn interop_send_to_explorer() {
    let peer = std::env::var("CS_PEER").expect("CS_PEER");
    let [ip, port, fp] = peer.split(' ').collect::<Vec<_>>()[..] else { panic!("CS_PEER") };
    start().unwrap();
    let out = temp("interop");
    let files: Vec<PathBuf> = ["ภาพ หนึ่ง+1%.jpg", "two.mp4"].iter().map(|n| out.join(n)).collect();
    fs::write(&files[0], vec![1u8; 3_000_000]).unwrap();
    fs::write(&files[1], b"video").unwrap();
    let d = Device { fingerprint: fp.into(), name: "Explorer".into(), system: "linux".into(), port: port.parse().unwrap(), addresses: vec![ip.into()], seen: Instant::now() };
    let went = offer_and_send(&d, "Photos test", &files, 3_000_005, &AtomicBool::new(false));
    assert!(matches!(went, Ok(2)), "{}", match went { Err(Stop::Failed(e)) => e, Err(Stop::Declined) => "declined".into(), Err(Stop::Unreachable) => "unreachable".into(), Ok(n) => n.to_string() });
    stop();
}

/// Lets an IngUn Explorer find this device and send to it. Writes "port fingerprint" to CS_READY and accepts for a
/// minute.
#[test]
#[ignore = "needs IngUn Explorer running"]
fn interop_receive_from_explorer() {
    let inbox = temp("interop-in").join("CloudShare");
    // SAFETY: set before anything reads it, in a test run on its own.
    unsafe { std::env::set_var("INGUN_CLOUDSHARE", &inbox) };
    start().unwrap();
    {
        let s = state();
        fs::write(std::env::var("CS_READY").unwrap(), format!("{} {}", s.port, s.id.as_ref().unwrap().fingerprint)).unwrap();
    }
    let until = Instant::now() + Duration::from_secs(60);
    while Instant::now() < until {
        std::thread::sleep(Duration::from_millis(100));
        let id = state().open.as_ref().filter(|o| o.yes.is_none()).map(|o| (o.id.clone(), o.code.clone()));
        if let Some((id, code)) = id {
            println!("OFFER code={code}");
            call(&json!({"do": "answer", "id": id, "yes": true})).unwrap();
        }
        if inbox.is_dir() && fs::read_dir(&inbox).unwrap().flatten().any(|e| !e.file_name().to_string_lossy().starts_with(".ingun-")) && state().sessions.is_empty() {
            break;
        }
    }
    println!("DEVICES {:?}", state().devices.values().map(|d| d.name.clone()).collect::<Vec<_>>());
    let got: Vec<String> = fs::read_dir(&inbox).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    println!("GOT {got:?}");
    assert!(!got.is_empty());
    stop();
}
