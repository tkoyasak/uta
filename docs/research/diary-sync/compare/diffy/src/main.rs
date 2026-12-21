// Reads JSON lines [base, ours, theirs] of newline-joined units; prints {"ask":bool,"text":...}.
use std::io::BufRead;
fn main() {
    for line in std::io::stdin().lock().lines() {
        let v: Vec<String> = serde_json::from_str(&line.unwrap()).unwrap();
        let out = match diffy::merge(&v[0], &v[1], &v[2]) {
            Ok(t) => serde_json::json!({"ask": false, "text": t}),
            Err(_) => serde_json::json!({"ask": true}),
        };
        println!("{}", out);
    }
}
