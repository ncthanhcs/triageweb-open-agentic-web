# Hồ sơ nộp bài Devpost — Open Agentic Web Challenge (AidMesh)

Tài liệu này chứa **toàn bộ hướng dẫn 15 phút để bạn tự deploy và nộp bài**, cùng **văn bản tiếng Anh chuẩn chấm giải** và **kịch bản quay video demo dưới 2 phút**.

---

## PHẦN 1: Checklist 4 bước để bạn tự nộp bài (khoảng 15–20 phút)

### Bước 1: Tạo repo GitHub công khai & đẩy code lên (3 phút)
1. Đăng nhập GitHub của bạn → bấm **New Repository** → đặt tên `aidmesh-open-agentic-web` → chọn **Public** → bấm **Create repository**.
2. Mở Terminal trên máy Mac của bạn và chạy 3 lệnh sau:
   ```bash
   cd /Users/nguyenchithanh/.gemini/antigravity/scratch/aidmesh-open-agentic-web
   git remote add origin https://github.com/<TEN_GITHUB_CUA_BAN>/aidmesh-open-agentic-web.git
   git branch -M main
   git push -u origin main
   ```

### Bước 2: Deploy trang web chạy công khai MIỄN PHÍ (2 phút)
Chọn **1 trong 2** cách (đều miễn phí 100%, không cần thẻ tín dụng):
* **Cách A — GitHub Pages (nhanh nhất):**
  1. Vào repo vừa tạo trên GitHub → chọn tab **Settings** → mục **Pages** (cột trái).
  2. Ở mục *Build and deployment* → chọn **Deploy from a branch** → Branch: `main`, Folder: `/ (root)` → bấm **Save**.
  3. Đợi ~1 phút, bạn sẽ có URL công khai: `https://<TEN_GITHUB_CUA_BAN>.github.io/aidmesh-open-agentic-web/`.
  4. Mở thử URL đó + thử mở `.../agent-manifest.json` xem trả JSON sạch là OK!
* **Cách B — Vercel (khuyến nghị nếu muốn có CORS header tối ưu cho peer ngoài):**
  1. Đăng nhập https://vercel.com bằng GitHub → **Add New Project** → chọn `aidmesh-open-agentic-web` → bấm **Deploy** (không cần chỉnh gì vì đã có sẵn `vercel.json`).

### Bước 3: Quay video demo dưới 2 phút & đăng YouTube (7 phút)
> **LƯU Ý CỰC QUAN TRỌNG CỦA BAN TỔ CHỨC:**
> - Video **BẮT BUỘC dưới 2 phút** (nên quay khoảng **1 phút 40 – 1 phút 50**).
> - **BẮT BUỘC có giọng người thật của bạn** nói giải thích (thể lệ cấm dùng giọng đọc AI hoặc video câm!). Bạn chỉ cần đọc chậm, rõ theo kịch bản ở **Phần 3** bên dưới.
> - Trên Mac: nhấn `Cmd + Shift + 5` → chọn quay màn hình cửa sổ trình duyệt đang mở trang AidMesh (bật Microphone trong mục Options).
> - Đăng lên YouTube ở chế độ **Public** (hoặc **Unlisted** nếu muốn, nhưng thể lệ khuyên để **Public**).
> - Chụp thêm 3 ảnh màn hình đẹp để đính kèm Devpost:
>   1. Màn hình chính **Topology & Live Trace** sau khi chạy Kịch bản 1.
>   2. Hộp thoại **Fail-Closed Peer Consent** hoặc **Irreversible Action Human Gate**.
>   3. Tab **Spec Auditor & Peer Linker** hiện `12 / 12 PASS`.

### Bước 4: Nộp bài trên Devpost (5 phút)
1. Truy cập trang cuộc thi **Open Agentic Web Challenge** trên https://devpost.com → bấm **Join Hackathon** → bấm **Start project**.
2. Điền các mục bằng nội dung chuẩn tiếng Anh ở **Phần 2** bên dưới.
3. Dán link Live Demo (GitHub Pages / Vercel), link GitHub Repo, link YouTube video và 3 ảnh chụp màn hình.
4. Kiểm tra lại hạn chót (**11/01/2027 lúc 16:00 UTC**) và bấm **Submit Project**!

---

## PHẦN 2: Nội dung nộp Devpost (Tiếng Anh — Copy & Paste trực tiếp)

### Project Name
`AidMesh — Open Agentic Web for Decentralized Crisis & Mutual-Aid Coordination`

### Tagline (Short description)
`A zero-backend, browser-native Open Agentic Website that coordinates disaster relief across independent community peer networks with fail-closed consent, WebMCP, and BYO-LLM sovereignty.`

### Built With (Tags)
`javascript`, `html5`, `css3`, `open-agentic-web`, `webmcp`, `a2a`, `multi-agent`, `json-schema`, `cors`, `deno`

### Project Story (Paste into Devpost Description)

#### Inspiration
When natural disasters such as floods or power outages strike, local responders—community shelters, mobile medical clinics, and volunteer rescue fleets—struggle with fragmented information. Relying on centralized, proprietary AI SaaS platforms introduces single points of failure, vendor lock-in, and high infrastructure costs.

We built **AidMesh** to prove the core promise of the **Open Agentic Web**: any local clinic, shelter, or civic organization can publish an ordinary static HTTPS website containing declarative JSON agent blueprints (`agent-manifest.json`, `links.json`, and `*.network.json`) and immediately join an interoperable, browser-native multi-agent coordination mesh—with **zero backend servers and zero vendor lock-in**.

#### What it does
**AidMesh** is a fully conforming, 100% client-side Open Agentic Website for crisis and mutual-aid coordination:
- **3 Interoperable Declarative Agent Networks:**
  - `aid-coordinator.network.json` (`triage_frontman`, `resource_matcher`, `route_planner`, `safety_auditor`)
  - `clinic-peer.network.json` (`clinic_steward` — St. Jude Mobile Clinic peer exposing cold-chain insulin, trauma kits, and oxygen stock with walk-in buffer protection)
  - `logistics-peer.network.json` (`fleet_dispatcher` — Harbor Volunteer Fleet peer exposing 4x4 vehicles and rescue boats)
- **Live Browser Runtime & Animated Topology Graph:** Fetches `agent-manifest.json`, `links.json`, `.well-known/agent-card.json`, and `*.network.json` directly in the browser tab and visualizes multi-agent delegation and cross-network hops in real time.
- **Fail-Closed Cross-Network Peer Consent:** Before any data leaves `aid-coordinator` to `clinic-peer`, `logistics-peer`, or a dynamically linked external Open Agentic Website, the policy engine checks `allowed_peers` and pauses for explicit visitor consent (`Approve Once`, `Approve for Tab Session`, or `Deny`).
- **WebMCP Browser Tools (`navigator.modelContext`) + Human-in-the-Loop Irreversible Gate:** Registers 7 JSON-Schema-validated WebMCP tools explicitly classified as `read`, `write`, or `irreversible`. Irreversible actions (`commit_emergency_dispatch`, `publish_mesh_alert`) strictly block until confirmed by the human operator, then mutate the live Operations Board transparently.
- **BYO-LLM Sovereignty + Zero-Key Judge Mode:** Visitors can supply their own session-only API key for OpenAI, Mozilla Otari / OpenAI-compatible gateways, Google Gemini, Anthropic Claude, or local Ollama—or test the entire end-to-end architecture immediately offline using our deterministic Zero-Key Judge Simulator.
- **Reusable Open-Source Primitive — Live 12-Point MVP Spec Auditor & External Peer Linker:** Any judge or developer can paste an external Open Agentic Website URL into AidMesh to fetch its manifest over CORS, audit it against 12 MVP profile checks, and link it into the live browser topology.

#### How we built it
We intentionally built AidMesh as a **zero-build, zero-dependency static ES Module web application** using pure HTML5, CSS3, and modular JavaScript—demonstrating that portable multi-agent systems need nothing more than ordinary web standards (HTTP/S, JSON, CORS, and a browser tab).
- **Discovery & Spec Layer:** Static `agent-manifest.json`, `links.json`, `.well-known/agent-card.json`, and three Neuro-SAN-aligned `*.network.json` files served with open CORS headers (`vercel.json` / `_headers`).
- **Browser Runtime (`src/runtime/`):** Separate modules for `manifest-loader.js`, `policy-engine.js`, `webmcp-registry.js`, `llm-providers.js`, `orchestrator.js`, and `spec-validator.js`.
- **Automated Verification:** Tested with a Deno test suite (`tests/runtime.test.js`) verifying 12/12 MVP spec compliance, fail-closed peer blocking, JSON Schema enforcement, medical walk-in buffer protection, and irreversible confirmation gates.

#### Challenges we ran into
- **Designing true fail-closed UX without breaking flow:** Asynchronous pausing of a multi-agent delegation loop mid-flight to await interactive visitor consent—and gracefully degrading if a user clicks *Deny*—required clean Promise-based policy gates inside `PolicyEngine` and `AgenticOrchestrator`.
- **Making real BYO-LLM seamless for judges:** Requiring judges to configure API keys before testing creates friction, while hardcoding server keys violates user sovereignty. Solving this with a dual-mode BYO-LLM engine (Zero-Key deterministic runtime + direct browser-to-LLM adapters for OpenAI, Mozilla Otari, Gemini, Claude, and Ollama) gave us both instant testability and true sovereignty.

#### Accomplishments that we're proud of
- **12/12 Open Agentic Web MVP Compliance** verified both automatically in CI (`deno test`) and live inside the app's Spec Auditor tab.
- **Zero backend, zero build tools, 100% static deployable:** Any NGO can fork the repo and stand up a peer node on GitHub Pages in two minutes.
- **Reusable External Peer Auditor:** Turns AidMesh from a single demo into a live debugging and interoperability tool for the broader Open Agentic Web ecosystem.

#### What we learned
Declarative JSON agent networks combined with typed WebMCP action classifications (`read`/`write`/`irreversible`) make multi-agent systems dramatically easier to audit, reason about, and trust than opaque server-side agent wrappers.

#### What's next
- Adding cryptographic signature verification (JWS) for peer manifests and disaster alert authenticity.
- Supporting offline-first Progressive Web App (PWA) caching and WebRTC local-mesh peer discovery for zero-connectivity disaster zones.
- Publishing community templates so local shelters and volunteer groups can generate compliant `*.network.json` blueprints in seconds.

---

## PHẦN 3: Kịch bản quay Video Demo dưới 2 phút (1:45 — Đọc bằng giọng thật)

*Chuẩn bị trước khi bấm quay:* Mở trang AidMesh đã deploy (full cửa sổ 1440×900), bấm **Reset Demo**, mở sẵn tab **Topology & Live Trace**.

* **[0:00 – 0:20] Mở đầu & Giới thiệu (trên màn hình chính)**
  > "Hi everyone! This is **AidMesh**, a 100% browser-native Open Agentic Website for decentralized disaster relief and mutual-aid coordination. There is zero backend server here—when this page loads, the browser fetches our public `agent-manifest.json`, `links.json`, A2A agent card, and three declarative JSON agent networks directly over static HTTPS, passing all 12 Open Agentic Web MVP compliance checks."

* **[0:20 – 0:40] Chạy Kịch bản 1 & Fail-Closed Peer Consent**
  *(Bấm nút: `1. Cross-Network Medical Dispatch (Full Spec Flow)`)*
  > "Let's test a real emergency: a flood zone needs 6 insulin cold-chain packs. Watch the topology graph—`triage_frontman` delegates locally to `route_planner` and `resource_matcher` using read-only WebMCP tools. Next, when it needs to contact an external peer—the St. Jude Mobile Clinic—our fail-closed policy engine pauses and asks for explicit visitor consent, showing the exact JSON payload. I'll click **Approve Once**."
  *(Bấm `Approve Once` cho `clinic-peer`, rồi bấm `Approve Once` cho `logistics-peer`)*
  > "The clinic reserves 6 packs while protecting its walk-in safety buffer, and now we approve linking to the Harbor Volunteer Fleet peer to select a flood-capable 4x4 vehicle."

* **[0:40 – 1:05] Cổng xác nhận hành động Irreversible & Bảng vận hành trực tiếp**
  *(Khi hộp thoại đỏ `IRREVERSIBLE ACTION • HUMAN GATE` hiện lên)*
  > "Finally, dispatching a real rescue vehicle is classified as an **irreversible** WebMCP action. The agent cannot execute it alone—it routes through `safety_auditor` and waits for human confirmation. I'll click **Confirm & Execute Action**."
  *(Bấm `Confirm & Execute Action`, rồi chuyển sang tab **Live Operations Board**)*
  > "On the Live Operations Board, our state updated cleanly via WebMCP—Alpha-4x4 is now en route, and clinic insulin stock dropped from 24 to 18 available with 6 reserved."

* **[1:05 – 1:30] Spec Auditor, External Peer Linker, WebMCP & BYO-LLM**
  *(Chuyển sang tab **Spec Auditor & Peer Linker**, chỉ vào `12 / 12 PASS` và ô nhập URL peer ngoài)*
  > "In the Spec Auditor tab, judges can inspect every live declarative JSON file, verify all 12 MVP compliance checks, or paste any external Open Agentic Website URL to audit and peer-link it over CORS."
  *(Chuyển nhanh sang **WebMCP & Audit Ledger**, rồi bấm mở **BYO-LLM** ở góc trên phải)*
  > "Every tool is exposed via WebMCP with a full consent audit ledger, and our BYO-LLM controls let visitors plug in their own OpenAI, Mozilla Otari, Gemini, Claude, or local Ollama key strictly inside browser session storage."

* **[1:30 – 1:45] Kết thúc**
  *(Đóng modal BYO-LLM về lại màn hình Topology)*
  > "AidMesh shows how ordinary static websites can form a resilient, user-sovereign agentic web for social good. Try the live link and open-source repo in our submission—thank you!"
