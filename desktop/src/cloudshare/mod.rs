//! CloudShare: send photos and videos straight to devices nearby, and take in what they send. It speaks the same
//! language as CloudShare in IngUn Explorer, so both apps send to each other.
//!
//! Devices on the same network find each other with a small message every two seconds. One offers files, the other
//! accepts, and the files travel over an encrypted link to the certificate that the receiver announced. Both screens show
//! the same four digits. The sender commits to its half of the digits before it sees the other half, so someone in
//! between cannot try until they match. Nobody types a password: the receiver decides each time.
//!
//! IngUn Explorer also finds devices with Bluetooth and links them with a Wi-Fi of their own. This app works over a
//! network that both devices are on.

pub mod http;
pub mod id;
pub mod tls;

use crate::{files, library, media, server};
use http::{Body, BodyReader, Head};
use id::{Identity, hmac_hex, random, sha256_hex};
use rustls::{ServerConfig, ServerConnection, StreamOwned};
use serde_json::{Value, json};
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{self, BufReader, Read, Write},
    net::{IpAddr, Ipv4Addr, SocketAddr, TcpListener, TcpStream, UdpSocket},
    path::{Component, Path, PathBuf},
    sync::{
        Arc, Mutex, MutexGuard, OnceLock, PoisonError,
        atomic::{AtomicBool, AtomicU64, Ordering},
        mpsc,
    },
    time::{Duration, Instant},
};

pub const BEACON_PORT: u16 = 42044;
const PART: &str = ".ingunpart";
/// How long a sender waits for the person on the other side.
const PATIENCE: Duration = Duration::from_secs(60);
/// A transfer that stays silent this long ends.
const QUIET: Duration = Duration::from_secs(120);

#[derive(Clone)]
pub struct Device {
    pub fingerprint: String,
    pub name: String,
    pub system: String,
    pub port: u16,
    pub addresses: Vec<String>,
    seen: Instant,
}

impl Device {
    /// Reads an announcement, as IngUn Explorer writes it.
    pub fn parse(j: &Value) -> Option<Device> {
        if j["app"] != "ingun" || j["v"] != 1 {
            return None;
        }
        let fingerprint = j["id"].as_str().filter(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)))?;
        let port = j["port"].as_u64().filter(|p| (1..=65535).contains(p))? as u16;
        let name = clean(j["name"].as_str()?, 60);
        let addresses = j["ips"].as_array().into_iter().flatten().take(8).filter_map(Value::as_str).filter(|a| a.parse::<IpAddr>().is_ok()).map(str::to_owned).collect();
        Some(Device { fingerprint: fingerprint.to_owned(), name, system: j["os"].as_str().unwrap_or_default().to_owned(), port, addresses, seen: Instant::now() })
    }
}

/// Text from another device, without control and direction characters.
pub fn clean(s: &str, most: usize) -> String {
    let c: String = s.chars().filter(|c| !(c.is_control() || ('\u{202a}'..='\u{202e}').contains(c) || ('\u{2066}'..='\u{2069}').contains(c))).take(most).collect();
    let c = c.trim();
    if c.is_empty() { "?".into() } else { c.to_owned() }
}

/// The four digits both screens show.
pub fn check_code(fingerprint: &str, nonce: &str, other: &str, ticket_hash: &str) -> String {
    let h = ring::digest::digest(&ring::digest::SHA256, [fingerprint, nonce, other, ticket_hash].join("\n").as_bytes());
    let h = h.as_ref();
    format!("{:04}", u32::from_be_bytes([h[0], h[1], h[2], h[3]]) % 10000)
}

/// Somebody wants to send files here.
struct Offer {
    id: String,
    nonce: String,
    commit: String,
    heard: Instant,
    from: String,
    first: String,
    count: u64,
    bytes: u64,
    ticket: String,
    code: String,
    yes: Option<bool>,
}

/// Files arriving after an accepted offer.
struct Session {
    dir: PathBuf,
    key: String,
    limit: u64,
    received: u64,
    last: Instant,
    from: String,
    nonces: HashSet<String>,
}

/// Files on their way to another device.
struct Sending {
    to: String,
    count: usize,
    code: String,
    step: &'static str,
    done: u64,
    total: u64,
    cancel: Arc<AtomicBool>,
}

#[derive(Default)]
struct State {
    /// Changes each time CloudShare starts or stops, so that threads of an earlier start end.
    generation: u64,
    running: bool,
    id: Option<Arc<Identity>>,
    config: Option<Arc<ServerConfig>>,
    port: u16,
    name: String,
    devices: HashMap<String, Device>,
    greeted: HashMap<String, Offer>,
    greetings: Vec<Instant>,
    open: Option<Offer>,
    sessions: HashMap<String, Session>,
    sending: Option<Sending>,
    told: HashMap<IpAddr, Instant>,
    fails: HashMap<IpAddr, (u32, Instant)>,
}

fn state() -> MutexGuard<'static, State> {
    static ONE: OnceLock<Mutex<State>> = OnceLock::new();
    ONE.get_or_init(Mutex::default).lock().unwrap_or_else(PoisonError::into_inner)
}

// ---- the page

/// What the page shows.
fn view(s: &State) -> Value {
    // Answers to calls and news can cross on their way to the page. It keeps the newest.
    static NEWS: AtomicU64 = AtomicU64::new(0);
    let mut devices: Vec<&Device> = s.devices.values().collect();
    devices.sort_by_key(|d| d.name.to_lowercase());
    json!({
        "n": NEWS.fetch_add(1, Ordering::Relaxed) + 1,
        "on": s.running,
        "name": s.name,
        "devices": devices.iter().map(|d| json!({"id": d.fingerprint, "name": d.name, "os": d.system})).collect::<Vec<_>>(),
        "offer": s.open.as_ref().filter(|o| o.yes.is_none()).map(|o| json!({"id": o.id, "from": o.from, "count": o.count, "first": o.first, "bytes": o.bytes, "code": o.code})),
        "sending": s.sending.as_ref().map(|x| json!({"to": x.to, "count": x.count, "code": x.code, "step": x.step, "done": x.done, "total": x.total})),
        "incoming": s.sessions.values().next().map(|x| json!({"from": x.from, "done": x.received})),
    })
}

fn tell_page(s: &State) {
    server::say("cloudshare", &view(s));
}

fn changed() {
    let s = state();
    tell_page(&s);
}

/// Calls from the page.
pub fn call(q: &Value) -> Result<Value, String> {
    match q["do"].as_str().unwrap_or_default() {
        "on" => {
            files::store("cloudshare.json", &json!({"on": true}));
            start()?;
        }
        "off" => {
            files::store("cloudshare.json", &json!({"on": false}));
            stop();
        }
        "answer" => {
            let mut s = state();
            if let Some(o) = s.open.as_mut().filter(|o| Some(o.id.as_str()) == q["id"].as_str()) {
                o.yes.get_or_insert(q["yes"] == json!(true));
                o.heard = Instant::now();
            }
            if s.open.as_ref().is_some_and(|o| o.yes == Some(false)) {
                s.open = None;
            }
        }
        "send" => {
            let paths: Vec<PathBuf> = q["paths"].as_array().into_iter().flatten().filter_map(Value::as_str).map(PathBuf::from).filter(|p| p.is_file()).collect();
            send(q["to"].as_str().unwrap_or_default(), paths)?;
        }
        "cancel" => {
            if let Some(x) = &state().sending {
                x.cancel.store(true, Ordering::Relaxed);
            }
        }
        _ => {}
    }
    let s = state();
    Ok(view(&s))
}

/// At the start of the app: CloudShare runs when it ran last time.
pub fn resume() {
    if files::load::<Value>("cloudshare.json")["on"] == json!(true) {
        std::thread::spawn(|| {
            if let Err(e) = start() {
                eprintln!("CloudShare: {e}");
            }
        });
    }
}

// ---- starting and stopping

pub fn start() -> Result<(), String> {
    let mut s = state();
    if s.running {
        return Ok(());
    }
    let id = Arc::new(Identity::load(&if cfg!(test) { std::env::temp_dir().join("cs-test-id.json") } else { files::home().join("cloudshare-id.json") }));
    let config = tls::server(&id).map_err(|e| e.to_string())?;
    let listener = TcpListener::bind((Ipv4Addr::UNSPECIFIED, 0)).map_err(|e| e.to_string())?;
    s.port = listener.local_addr().map_err(|e| e.to_string())?.port();
    s.generation += 1;
    s.running = true;
    s.id = Some(id);
    s.config = Some(config);
    s.name = device_name();
    let generation = s.generation;
    tell_page(&s);
    drop(s);
    std::thread::spawn(move || serve(listener, generation));
    std::thread::spawn(move || listen(generation));
    std::thread::spawn(move || {
        while live(generation) {
            tick();
            std::thread::sleep(Duration::from_secs(2));
        }
    });
    Ok(())
}

pub fn stop() {
    let mut s = state();
    if !s.running {
        return;
    }
    s.running = false;
    s.generation += 1;
    if let Some(x) = &s.sending {
        x.cancel.store(true, Ordering::Relaxed);
    }
    s.open = None;
    s.greeted.clear();
    s.devices.clear();
    let port = s.port;
    let left: Vec<String> = s.sessions.keys().cloned().collect();
    tell_page(&s);
    drop(s);
    for k in left {
        finish(&k, false);
    }
    // Wakes the door, which then sees that it is no longer wanted.
    let _ = TcpStream::connect_timeout(&SocketAddr::from((Ipv4Addr::LOCALHOST, port)), Duration::from_secs(1));
}

fn live(generation: u64) -> bool {
    let s = state();
    s.running && s.generation == generation
}

/// What the computer is called.
pub fn device_name() -> String {
    let name = if cfg!(windows) {
        std::env::var("COMPUTERNAME").unwrap_or_default()
    } else if cfg!(target_os = "macos") {
        let mut c = std::process::Command::new("/usr/sbin/scutil");
        c.args(["--get", "ComputerName"]);
        c.output().ok().map(|o| String::from_utf8_lossy(&o.stdout).trim().to_owned()).unwrap_or_default()
    } else {
        fs::read_to_string("/etc/hostname").or_else(|_| fs::read_to_string("/proc/sys/kernel/hostname")).unwrap_or_default().trim().to_owned()
    };
    clean(&name, 60)
}

/// Addresses other devices can use to reach this one, with where to send a message to all on the same network.
fn local_addresses() -> Vec<(Ipv4Addr, Option<Ipv4Addr>)> {
    if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter(|i| !i.is_loopback())
        .filter_map(|i| match i.addr {
            if_addrs::IfAddr::V4(a) => Some((a.ip, a.broadcast)),
            _ => None,
        })
        .collect()
}

fn me() -> Option<Value> {
    let s = state();
    let id = s.id.as_ref()?;
    let ips: Vec<String> = local_addresses().iter().take(6).map(|(a, _)| a.to_string()).collect();
    Some(json!({"app": "ingun", "v": 1, "id": id.fingerprint, "name": s.name, "os": std::env::consts::OS, "port": s.port, "ips": ips, "host": 0}))
}

// ---- being found, and finding others

fn tick() {
    announce(None);
    let now = Instant::now();
    let mut s = state();
    let before = (s.devices.len(), s.open.is_some(), s.sessions.len());
    s.devices.retain(|_, d| now.duration_since(d.seen) < Duration::from_secs(14));
    if s.open.as_ref().is_some_and(|o| now.duration_since(o.heard) > if o.yes == Some(true) { PATIENCE } else { Duration::from_secs(12) }) {
        s.open = None;
    }
    let quiet: Vec<String> = s.sessions.iter().filter(|(_, x)| now.duration_since(x.last) > QUIET).map(|(k, _)| k.clone()).collect();
    let after = (s.devices.len(), s.open.is_some(), s.sessions.len());
    if before != after {
        tell_page(&s);
    }
    drop(s);
    for k in quiet {
        finish(&k, false);
    }
}

/// A computer can sit on several networks at once, and a message to all leaves through only one of them, so each
/// address sends its own.
fn announce(to: Option<IpAddr>) {
    let Some(msg) = me() else { return };
    let msg = msg.to_string();
    // Other apps on this computer hear it even where the network does not send messages to all back to their sender.
    if to.is_none()
        && let Ok(u) = UdpSocket::bind((Ipv4Addr::LOCALHOST, 0))
    {
        let _ = u.send_to(msg.as_bytes(), (Ipv4Addr::LOCALHOST, BEACON_PORT));
    }
    for (a, broadcast) in local_addresses() {
        let Ok(u) = UdpSocket::bind((a, 0)) else { continue };
        let _ = u.set_broadcast(true);
        if let Some(to) = to {
            let _ = u.send_to(msg.as_bytes(), (to, BEACON_PORT));
        } else {
            let o = a.octets();
            let mut all = vec![Ipv4Addr::BROADCAST, Ipv4Addr::new(o[0], o[1], o[2], 255)];
            all.extend(broadcast);
            all.dedup();
            for b in all {
                let _ = u.send_to(msg.as_bytes(), (b, BEACON_PORT));
            }
        }
    }
}

fn listen(generation: u64) {
    let socket = (|| -> io::Result<UdpSocket> {
        let s = socket2::Socket::new(socket2::Domain::IPV4, socket2::Type::DGRAM, Some(socket2::Protocol::UDP))?;
        s.set_reuse_address(true)?;
        #[cfg(any(target_os = "macos", target_os = "linux"))]
        s.set_reuse_port(true)?;
        s.bind(&SocketAddr::from((Ipv4Addr::UNSPECIFIED, BEACON_PORT)).into())?;
        let u: UdpSocket = s.into();
        u.set_read_timeout(Some(Duration::from_secs(1)))?;
        Ok(u)
    })();
    let Ok(socket) = socket else {
        // Another program holds the port. Others still answer when this device announces itself.
        return;
    };
    let mut buf = [0; 4096];
    while live(generation) {
        if let Ok((n, from)) = socket.recv_from(&mut buf) {
            heard(&buf[..n], from.ip());
        }
    }
}

/// Something came in on the beacon port.
pub fn heard(data: &[u8], from: IpAddr) {
    let Ok(j) = serde_json::from_slice::<Value>(data) else { return };
    if j["app"] == "ingun" && j["ask"] == 1 {
        if may_tell(from) {
            announce(Some(from));
        }
        return;
    }
    let Some(mut d) = Device::parse(&j) else { return };
    let mut s = state();
    // Messages to all come back to whoever sent them.
    if s.id.as_ref().is_none_or(|id| id.fingerprint == d.fingerprint) {
        return;
    }
    d.addresses.retain(|a| *a != from.to_string());
    d.addresses.insert(0, from.to_string());
    d.addresses.truncate(8);
    let fresh = !s.devices.contains_key(&d.fingerprint);
    let renamed = s.devices.get(&d.fingerprint).is_some_and(|o| o.name != d.name);
    s.devices.insert(d.fingerprint.clone(), d);
    if fresh || renamed {
        tell_page(&s);
    }
    drop(s);
    // Messages to all may get through in one direction only.
    if fresh && may_tell(from) {
        announce(Some(from));
    }
}

/// The answer is larger than the question, so a forged sender must not turn this into a flood: local addresses only,
/// and each at most once a second.
fn may_tell(a: IpAddr) -> bool {
    let IpAddr::V4(v4) = a else { return false };
    if !(v4.is_private() || v4.is_link_local()) {
        return false;
    }
    let mut s = state();
    let now = Instant::now();
    s.told.retain(|_, t| now.duration_since(*t) < Duration::from_secs(1));
    if s.told.len() >= 64 || s.told.contains_key(&a) {
        return false;
    }
    s.told.insert(a, now);
    true
}

// ---- the door: messages and files from others

fn serve(listener: TcpListener, generation: u64) {
    for tcp in listener.incoming() {
        if !live(generation) {
            return;
        }
        let Ok(tcp) = tcp else { continue };
        let Some(config) = state().config.clone() else { return };
        std::thread::spawn(move || {
            let peer = tcp.peer_addr().map(|a| a.ip()).unwrap_or(IpAddr::V4(Ipv4Addr::UNSPECIFIED));
            let _ = tcp.set_read_timeout(Some(Duration::from_secs(60)));
            let _ = tcp.set_nodelay(true);
            let Ok(conn) = ServerConnection::new(config) else { return };
            let _ = door(BufReader::with_capacity(256 << 10, StreamOwned::new(conn, tcp)), peer);
        });
    }
}

fn door(mut r: BufReader<StreamOwned<ServerConnection, TcpStream>>, peer: IpAddr) -> io::Result<()> {
    while let Some(head) = http::read_request(&mut r)? {
        let kind = head.body();
        if kind == Body::Bad {
            return http::respond(r.get_mut(), 400, "text/plain", b"");
        }
        let (status, body) = {
            let mut body = BodyReader::new(&mut r, kind);
            let answer = match head.header("x-ingun-session") {
                Some(session) if state().sessions.contains_key(session) => files_of(&head, session.to_owned(), &mut body, peer),
                _ if head.method == "POST" && head.path() == "/nearby" => message(&mut body),
                _ => (404, Vec::new()),
            };
            body.drain()?;
            answer
        };
        http::respond(r.get_mut(), status, "application/json", &body)?;
    }
    Ok(())
}

fn message(body: &mut dyn Read) -> (u16, Vec<u8>) {
    let mut raw = Vec::new();
    if body.take(8193).read_to_end(&mut raw).is_err() || raw.len() > 8192 {
        return (400, Vec::new());
    }
    match serde_json::from_slice::<Value>(&raw).ok().and_then(|m| answer(&m)) {
        Some(a) => (200, a.to_string().into_bytes()),
        None => (400, Vec::new()),
    }
}

/// Few enough a minute that a device in between cannot try until the check code happens to match.
fn may_greet(s: &mut State) -> bool {
    let now = Instant::now();
    s.greetings.retain(|t| now.duration_since(*t) < Duration::from_secs(60));
    s.greeted.retain(|_, o| now.duration_since(o.heard) < Duration::from_secs(12));
    if s.greetings.len() >= 30 || s.greeted.len() >= 8 {
        return false;
    }
    s.greetings.push(now);
    true
}

/// Answers one message. Everything comes over the encrypted link.
pub fn answer(m: &Value) -> Option<Value> {
    let text = |k: &str| m[k].as_str().map(str::to_owned);
    let mut s = state();
    if !s.running {
        return Some(json!({}));
    }
    let same = s.open.as_ref().is_some_and(|o| Some(o.id.as_str()) == m["id"].as_str());
    if same && let Some(o) = s.open.as_mut() {
        o.heard = Instant::now();
    }
    Some(match m["do"].as_str()? {
        "info" => {
            drop(s);
            me()?
        }
        "hello" => {
            let commit = text("commit")?;
            if s.open.is_some() || !may_greet(&mut s) {
                return Some(json!({}));
            }
            let o = Offer { id: random(9), nonce: random(12), commit, heard: Instant::now(), from: String::new(), first: String::new(), count: 0, bytes: 0, ticket: String::new(), code: String::new(), yes: None };
            let a = json!({"id": o.id, "nonce": o.nonce});
            s.greeted.insert(o.id.clone(), o);
            a
        }
        "offer" => {
            let Some(mut o) = m["id"].as_str().and_then(|id| s.greeted.remove(id)) else { return Some(json!({})) };
            let (nonce, ticket) = (text("nonce")?, text("ticket")?);
            if s.open.is_some() || sha256_hex(format!("{nonce}{ticket}").as_bytes()) != o.commit {
                return Some(json!({}));
            }
            let fingerprint = s.id.as_ref()?.fingerprint.clone();
            o.heard = Instant::now();
            o.from = clean(&text("name")?, 40);
            o.first = clean(&text("first")?, 60);
            o.count = m["count"].as_u64()?.max(1);
            o.bytes = m["bytes"].as_u64()?;
            o.code = check_code(&fingerprint, &nonce, &o.nonce, &ticket);
            o.ticket = ticket;
            s.open = Some(o);
            tell_page(&s);
            json!({"ok": true})
        }
        "status" if same => {
            let yes = s.open.as_ref()?.yes;
            if yes == Some(false) {
                s.open = None;
                tell_page(&s);
            }
            match yes {
                None => json!({"state": "waiting"}),
                Some(true) => json!({"state": "yes", "failed": false}),
                Some(false) => json!({"state": "no"}),
            }
        }
        "withdraw" if same => {
            s.open = None;
            tell_page(&s);
            json!({"ok": true})
        }
        "claim" if same && s.open.as_ref().is_some_and(|o| o.yes == Some(true) && text("ticket").is_some_and(|t| sha256_hex(t.as_bytes()) == o.ticket)) => {
            let o = s.open.take()?;
            drop(s);
            let a = open_session(&o).ok()?;
            changed();
            a
        }
        "finish" => {
            let session = text("session")?;
            let right = s.sessions.get(&session).is_some_and(|x| Some(x.key.as_str()) == m["key"].as_str());
            drop(s);
            if right {
                finish(&session, m["complete"] == json!(true));
            }
            json!({"ok": true})
        }
        _ => json!({}),
    })
}

/// Where received photos and videos go.
pub fn folder() -> PathBuf {
    if cfg!(feature = "testing") && let Some(f) = std::env::var_os("INGUN_CLOUDSHARE") {
        return f.into();
    }
    dirs::picture_dir().or_else(dirs::download_dir).or_else(dirs::home_dir).unwrap_or_else(std::env::temp_dir).join("CloudShare")
}

fn open_session(o: &Offer) -> io::Result<Value> {
    let dest = folder();
    fs::create_dir_all(&dest)?;
    let dir = dest.join(format!(".ingun-{}", random(6)));
    fs::create_dir(&dir)?;
    let session = random(24);
    let key = random(24).to_uppercase();
    // Files may grow a little between the offer and the sending, and a broken transfer starts over.
    let limit = o.bytes.saturating_mul(3).saturating_add(64 << 20);
    state().sessions.insert(session.clone(), Session { dir, key: key.clone(), limit, received: 0, last: Instant::now(), from: o.from.clone(), nonces: HashSet::new() });
    Ok(json!({"session": session, "key": key}))
}

/// Whether a file request is signed with the key of its session. Clocks differ between devices, so freshness comes from
/// the nonce.
fn signed(head: &Head, session: &mut Session) -> bool {
    let auth = head.header("x-ingun-auth").unwrap_or_default();
    let parts: Vec<&str> = auth.split(':').collect();
    let [nonce, time, sig] = parts[..] else { return false };
    let want = hmac_hex(&session.key, &format!("{}\n{}\n{nonce}\n{time}", head.method, head.target));
    let ok = same(want.as_bytes(), sig.as_bytes()) && session.nonces.insert(nonce.to_owned());
    if session.nonces.len() > 200_000 {
        session.nonces.clear();
    }
    ok
}

/// Compares without telling by its time how much matched.
fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0, |d, (x, y)| d | (x ^ y)) == 0
}

/// Maps a path of the other device into the folder of the session; None when it would lead out of it.
pub fn resolve(root: &Path, remote: &str) -> Option<PathBuf> {
    let mut path = root.to_path_buf();
    for part in remote.split('/').filter(|p| !p.is_empty()) {
        if part == ".." || part == "." || part.contains(['\\', '\0', ':']) || part.chars().any(char::is_control) {
            return None;
        }
        path.push(part);
    }
    (path.starts_with(root) && !path.strip_prefix(root).ok()?.components().any(|c| !matches!(c, Component::Normal(_)))).then_some(path)
}

fn entry(path: &Path) -> Option<Value> {
    let about = fs::symlink_metadata(path).ok()?;
    let name = path.file_name()?.to_string_lossy();
    Some(json!([name, u8::from(about.is_dir()), about.len(), files::modified(&about), 0]))
}

fn files_of(head: &Head, session: String, body: &mut dyn Read, peer: IpAddr) -> (u16, Vec<u8>) {
    let (root, ok) = {
        let mut s = state();
        let now = Instant::now();
        let (n, since) = s.fails.get(&peer).copied().unwrap_or((0, now));
        if n >= 10 && now.duration_since(since) < Duration::from_secs(60) {
            return (403, Vec::new());
        }
        let Some(x) = s.sessions.get_mut(&session) else { return (404, Vec::new()) };
        let ok = signed(head, x);
        x.last = now;
        let root = x.dir.clone();
        if ok {
            s.fails.remove(&peer);
        } else {
            let fresh = now.duration_since(since) >= Duration::from_secs(60);
            s.fails.insert(peer, if fresh { (1, now) } else { (n + 1, since) });
        }
        (root, ok)
    };
    if !ok {
        return (403, Vec::new());
    }
    let Some(path) = resolve(&root, &head.query("path").unwrap_or_else(|| "/".into())) else { return (400, Vec::new()) };
    let write = head.method != "GET";
    if write && path == root && head.path() != "/mkdir" {
        return (405, Vec::new());
    }
    let done = |r: io::Result<()>| match r {
        Ok(()) => (200, Vec::new()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => (404, b"Not found".to_vec()),
        Err(e) => (500, e.to_string().into_bytes()),
    };
    match (head.method.as_str(), head.path()) {
        ("GET", "/stat") => (200, entry(&path).unwrap_or(Value::Null).to_string().into_bytes()),
        ("GET", "/list") => match fs::read_dir(&path) {
            Ok(list) => (200, Value::Array(list.flatten().filter_map(|e| entry(&e.path())).collect()).to_string().into_bytes()),
            Err(e) => done(Err(e)),
        },
        ("PUT", "/file") => {
            let start: u64 = head.query("start").and_then(|s| s.parse().ok()).unwrap_or(0);
            let length = match head.body() {
                Body::Length(n) => Some(n),
                _ => None,
            };
            done(receive(&path, start, length, body, &session))
        }
        ("POST", "/mkdir") => done(fs::create_dir_all(&path)),
        ("POST", "/rename") => {
            let Some(to) = resolve(&root, &head.query("to").unwrap_or_else(|| "/".into())).filter(|t| *t != root) else { return (400, Vec::new()) };
            if to.exists() && head.query("replace").as_deref() != Some("1") {
                return (409, b"Already exists".to_vec());
            }
            done(fs::rename(&path, &to))
        }
        ("POST", "/delete") => done(match fs::symlink_metadata(&path) {
            Ok(m) if m.is_dir() => fs::remove_dir_all(&path),
            Ok(_) => fs::remove_file(&path),
            Err(_) => Ok(()),
        }),
        _ => (404, Vec::new()),
    }
}

/// Writes what arrives, counting it against what the sender announced.
fn receive(path: &Path, start: u64, length: Option<u64>, body: &mut dyn Read, session: &str) -> io::Result<()> {
    let mut f = fs::OpenOptions::new().create(true).write(true).truncate(false).open(path)?;
    f.set_len(start)?;
    io::Seek::seek(&mut f, io::SeekFrom::Start(start))?;
    let mut buf = vec![0; 256 << 10];
    let mut since = Instant::now();
    loop {
        let n = body.read(&mut buf)?;
        if n == 0 {
            break;
        }
        f.write_all(&buf[..n])?;
        let mut s = state();
        let x = s.sessions.get_mut(session).ok_or(io::ErrorKind::NotFound)?;
        x.received += n as u64;
        x.last = Instant::now();
        if x.received > x.limit {
            return Err(io::Error::other("More data than announced"));
        }
        if since.elapsed() > Duration::from_millis(250) {
            since = Instant::now();
            tell_page(&s);
        }
    }
    f.flush()?;
    if let Some(n) = length
        && f.metadata()?.len() != start + n
    {
        return Err(io::Error::other("Incomplete upload"));
    }
    Ok(())
}

/// Ends a transfer, keeping what arrived whole.
fn finish(key: &str, complete: bool) {
    let Some(x) = state().sessions.remove(key) else { return };
    let mut saved = Vec::new();
    let mut complete = complete;
    if place_all(&x.dir, &mut saved).is_err() {
        complete = false;
    }
    let _ = fs::remove_dir_all(&x.dir);
    std::thread::spawn(library::scan);
    let s = state();
    tell_page(&s);
    drop(s);
    let folder = x.dir.parent().map(Path::to_path_buf).unwrap_or_default();
    server::say("cloudshare-done", &json!({"from": x.from, "count": saved.len(), "complete": complete, "folder": folder, "saved": saved}));
}

fn place_all(dir: &Path, saved: &mut Vec<PathBuf>) -> io::Result<()> {
    drop_partials(dir)?;
    let dest = dir.parent().ok_or(io::ErrorKind::NotFound)?;
    let elsewhere = dirs::download_dir().filter(|d| d.is_dir());
    for e in fs::read_dir(dir)?.flatten() {
        let from = e.path();
        let media = matches!(media::kind(&from), Some(media::Kind::Picture | media::Kind::Raw | media::Kind::Video));
        // Only photos and videos belong with the pictures. Other files go where downloads go.
        let to = files::free(&match (&elsewhere, media || from.is_dir()) {
            (Some(d), false) => d.join(e.file_name()),
            _ => dest.join(e.file_name()),
        });
        if fs::rename(&from, &to).is_err() {
            fs::copy(&from, &to)?;
        }
        mark_foreign(&to);
        saved.push(to);
    }
    Ok(())
}

fn drop_partials(d: &Path) -> io::Result<()> {
    for e in walkdir::WalkDir::new(d).into_iter().flatten() {
        if e.file_type().is_file() && e.file_name().to_string_lossy().ends_with(PART) {
            fs::remove_file(e.path())?;
        }
    }
    Ok(())
}

/// Notes that a file came from another device, the way browsers do for downloads, so that the system checks it before
/// it runs.
fn mark_foreign(path: &Path) {
    if path.is_dir() {
        for e in walkdir::WalkDir::new(path).into_iter().flatten().filter(|e| e.file_type().is_file()) {
            mark_foreign(e.path());
        }
        return;
    }
    if cfg!(windows) {
        let mut ads = path.as_os_str().to_owned();
        ads.push(":Zone.Identifier");
        let _ = fs::write(ads, "[ZoneTransfer]\r\nZoneId=3\r\n");
    } else if cfg!(target_os = "macos") {
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let mut c = std::process::Command::new("/usr/bin/xattr");
        c.args(["-w", "com.apple.quarantine", &format!("0081;{now:x};IngUn Photos;")]).arg(path);
        let _ = c.output();
    }
}

// ---- sending

fn send(to: &str, paths: Vec<PathBuf>) -> Result<(), String> {
    if paths.is_empty() {
        return Err("nothing".into());
    }
    let mut s = state();
    if !s.running || s.sending.is_some() {
        return Err("busy".into());
    }
    let d = s.devices.get(to).cloned().ok_or("gone")?;
    let cancel = Arc::new(AtomicBool::new(false));
    let total = paths.iter().filter_map(|p| fs::metadata(p).ok()).map(|m| m.len()).sum();
    s.sending = Some(Sending { to: d.name.clone(), count: paths.len(), code: String::new(), step: "asking", done: 0, total, cancel: cancel.clone() });
    let me = s.name.clone();
    tell_page(&s);
    drop(s);
    std::thread::spawn(move || {
        let result = offer_and_send(&d, &me, &paths, total, &cancel);
        let mut s = state();
        s.sending = None;
        tell_page(&s);
        drop(s);
        let (kind, sent) = match result {
            Ok(n) => ("sent", n),
            Err(Stop::Declined) if cancel.load(Ordering::Relaxed) => ("cancelled", 0),
            Err(Stop::Declined) => ("declined", 0),
            Err(Stop::Unreachable) => ("unreachable", 0),
            Err(Stop::Failed(e)) => {
                eprintln!("CloudShare to {}: {e}", d.name);
                ("failed", 0)
            }
        };
        server::say("cloudshare-sent", &json!({"result": kind, "to": d.name, "count": sent}));
    });
    Ok(())
}

enum Stop {
    Declined,
    Unreachable,
    Failed(String),
}

impl From<io::Error> for Stop {
    fn from(e: io::Error) -> Self {
        Stop::Failed(e.to_string())
    }
}

/// The first of the device's addresses that answers.
fn reach(d: &Device) -> Option<String> {
    let (tx, rx) = mpsc::channel();
    for a in d.addresses.clone() {
        let (tx, port, fp) = (tx.clone(), d.port, d.fingerprint.clone());
        std::thread::spawn(move || {
            if tls::connect(&a, port, &fp, Duration::from_secs(3)).is_ok() {
                let _ = tx.send(a);
            }
        });
    }
    drop(tx);
    rx.recv_timeout(Duration::from_secs(5)).ok()
}

fn post(host: &str, d: &Device, m: &Value) -> Result<Value, Stop> {
    let mut link = tls::connect(host, d.port, &d.fingerprint, Duration::from_secs(10))?;
    let body = m.to_string();
    let r = http::request(&mut link, "POST", host, d.port, "/nearby", &[("Content-Type", "application/json".into())], body.len() as u64, &mut body.as_bytes())?;
    if r.status != 200 {
        return Err(Stop::Failed(format!("HTTP {}", r.status)));
    }
    serde_json::from_slice(&r.body).map_err(|e| Stop::Failed(e.to_string()))
}

fn set_step(work: impl FnOnce(&mut Sending)) {
    let mut s = state();
    if let Some(x) = s.sending.as_mut() {
        work(x);
        tell_page(&s);
    }
}

/// Asks [d] to take the files and sends them. Returns how many went.
fn offer_and_send(d: &Device, me: &str, paths: &[PathBuf], total: u64, cancel: &AtomicBool) -> Result<usize, Stop> {
    let host = reach(d).ok_or(Stop::Unreachable)?;
    let names = unique_names(paths);
    let (nonce, ticket) = (random(12), random(24));
    let ticket_hash = sha256_hex(ticket.as_bytes());
    let hello = post(&host, d, &json!({"do": "hello", "commit": sha256_hex(format!("{nonce}{ticket_hash}").as_bytes())}))?;
    let (Some(oid), Some(other)) = (hello["id"].as_str(), hello["nonce"].as_str()) else { return Err(Stop::Failed("the other device is busy".into())) };
    let oid = oid.to_owned();
    let code = check_code(&d.fingerprint, &nonce, other, &ticket_hash);
    set_step(|x| x.code = code);
    let asked = (|| {
        post(&host, d, &json!({"do": "offer", "id": oid, "nonce": nonce, "ticket": ticket_hash, "name": clean(me, 40), "os": std::env::consts::OS, "count": paths.len(), "first": clean(&names[0], 60), "bytes": total}))?;
        let until = Instant::now() + PATIENCE;
        loop {
            std::thread::sleep(Duration::from_millis(500));
            if cancel.load(Ordering::Relaxed) || Instant::now() > until {
                return Err(Stop::Declined);
            }
            let r = post(&host, d, &json!({"do": "status", "id": oid}))?;
            match r["state"].as_str() {
                Some("yes") => break,
                Some("waiting") => {}
                _ => return Err(Stop::Declined),
            }
        }
        let j = post(&host, d, &json!({"do": "claim", "id": oid, "ticket": ticket}))?;
        match (j["session"].as_str(), j["key"].as_str()) {
            (Some(s), Some(k)) => Ok((s.to_owned(), k.to_owned())),
            _ => Err(Stop::Unreachable),
        }
    })();
    let (session, key) = match asked {
        Ok(a) => a,
        Err(e) => {
            let _ = post(&host, d, &json!({"do": "withdraw", "id": oid}));
            return Err(e);
        }
    };
    set_step(|x| x.step = "sending");
    let sent = AtomicU64::new(0);
    let mut went = 0;
    let mut outcome = Ok(());
    for (path, name) in paths.iter().zip(&names) {
        if cancel.load(Ordering::Relaxed) {
            outcome = Err(Stop::Declined);
            break;
        }
        match upload(&host, d, &session, &key, path, name, &sent, cancel) {
            Ok(()) => went += 1,
            Err(e) => {
                outcome = Err(e);
                break;
            }
        }
    }
    let _ = post(&host, d, &json!({"do": "finish", "session": session, "key": key, "complete": outcome.is_ok()}));
    outcome.map(|()| went)
}

/// Names as they arrive: two files of the same name from different folders must not take each other's place.
pub fn unique_names(paths: &[PathBuf]) -> Vec<String> {
    let mut taken = HashSet::new();
    paths
        .iter()
        .map(|p| {
            let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "file".into());
            let (stem, ext) = match name.rfind('.') {
                Some(i) if i > 0 => (&name[..i], &name[i..]),
                _ => (name.as_str(), ""),
            };
            let mut n = name.clone();
            let mut i = 2;
            while !taken.insert(n.to_lowercase()) {
                n = format!("{stem} ({i}){ext}");
                i += 1;
            }
            n
        })
        .collect()
}

/// One request of the transfer, signed with the session's key.
#[allow(clippy::too_many_arguments)]
fn signed_request(host: &str, d: &Device, session: &str, key: &str, method: &str, target: &str, length: u64, body: &mut dyn Read) -> Result<http::Response, Stop> {
    let mut link = tls::connect(host, d.port, &d.fingerprint, Duration::from_secs(10))?;
    let nonce = random(18);
    let time = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |t| t.as_millis());
    let auth = format!("{nonce}:{time}:{}", hmac_hex(key, &format!("{method}\n{target}\n{nonce}\n{time}")));
    let r = http::request(&mut link, method, host, d.port, target, &[("x-ingun-session", session.into()), ("x-ingun-auth", auth)], length, body)?;
    if r.status != 200 {
        return Err(Stop::Failed(format!("HTTP {}: {}", r.status, String::from_utf8_lossy(&r.body))));
    }
    Ok(r)
}

/// Counts what leaves, and stops when asked.
struct Metered<'a, R> {
    inner: R,
    sent: &'a AtomicU64,
    cancel: &'a AtomicBool,
    told: Instant,
}

impl<R: Read> Read for Metered<'_, R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if self.cancel.load(Ordering::Relaxed) {
            return Err(io::Error::new(io::ErrorKind::Interrupted, "cancelled"));
        }
        let n = self.inner.read(buf)?;
        let done = self.sent.fetch_add(n as u64, Ordering::Relaxed) + n as u64;
        if self.told.elapsed() > Duration::from_millis(250) {
            self.told = Instant::now();
            set_step(|x| x.done = done);
        }
        Ok(n)
    }
}

/// Written under a temporary name first, as IngUn Explorer does, so that an interrupted transfer never leaves a broken
/// file under the real name.
#[allow(clippy::too_many_arguments)]
fn upload(host: &str, d: &Device, session: &str, key: &str, path: &Path, name: &str, sent: &AtomicU64, cancel: &AtomicBool) -> Result<(), Stop> {
    let file = fs::File::open(path)?;
    let length = file.metadata()?.len();
    let (part, whole) = (format!("/{name}{PART}"), format!("/{name}"));
    let mut body = Metered { inner: io::BufReader::with_capacity(256 << 10, file), sent, cancel, told: Instant::now() };
    signed_request(host, d, session, key, "PUT", &format!("/file?path={}&start=0", http::encode(&part)), length, &mut body).map_err(|e| if cancel.load(Ordering::Relaxed) { Stop::Declined } else { e })?;
    signed_request(host, d, session, key, "POST", &format!("/rename?path={}&to={}", http::encode(&part), http::encode(&whole)), 0, &mut io::empty())?;
    Ok(())
}

#[cfg(test)]
mod tests;
