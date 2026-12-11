# Product Requirements Document (PRD): Orbital Tether — Zero-G Salvage

**Document Purpose:** 기존 웹 게임(오토슈터·클리커·퍼즐)과 완전히 다른 **2D 무중력 물리 와이어 액션 + 하이리스크 익스트랙션(Push-Your-Luck)** 장르로, 크레이지게임즈(CrazyGames) QA 독창성 심사와 높은 리텐션·수익화를 동시에 달성하기 위한 상세 개발 기획서입니다.  
**Target Platform:** CrazyGames (Desktop Web & Mobile Web, 16:9 Responsive)  
**Target Rating:** PEGI 12  
**Target Tech Stack:** TypeScript + Vite + HTML5 Canvas 2D (Custom 2D Rigid-Body & Spring-Tether Physics) + Web Audio API + CrazyGames HTML5 SDK v3  

## 1. 제품 개요 및 차별화 전략

### 1.1 한 줄 컨셉 (High-Concept Pitch)
**"무중력 우주 폐기장에서 자석 와이어(Tether)로 거대한 잔해·폭탄·고급 유물을 낚아채 원심력으로 휘둘러 적과 장애물을 부수고, 연료가 바닥나기 전에 모선으로 끌고 귀환하는 물리 익스트랙션 액션 게임."**

### 1.2 시장 차별화 포인트 (Why It Stands Out on CrazyGames)
- **물리 장난감(Physics Toy) 기반의 즉각적 손맛:** 클릭 한 번으로 와이어를 걸고, 기체를 회전시켜 무거운 잔해를 철퇴처럼 휘두르거나(Slingshot) 적 터렛에 던져 박살 내는 물리적 쾌감이 첫 5초 만에 전달됩니다.
- **무게와 욕심이 만드는 하이리스크 긴장감:** 비싼 화물을 많이 매달수록 기체의 관성과 무게가 물리적으로 무거워져 조종이 묵직해집니다. 욕심내어 더 깊은 구역으로 들어갈지, 지금 모선으로 안전하게 귀환해 정산할지 매 순간 결정하는 **익스트랙션 루프**가 중독적인 재도전을 유도합니다.
- **인더스트리얼 SF 아트 디렉션:** 흔한 사이버펑크 네온 스타일에서 벗어나, **경고 황색(`#F59E0B`), 녹슨 오렌지(`#EA580C`), 브러시드 스틸(`#94A3B8`), 우주 차콜(`#111318`)** 조합의 묵직한 산업용 우주선 감성으로 포털 썸네일에서 즉시 눈에 띕니다.
- **초경량 번들:** 커스텀 2D 강체·스프링 물리 엔진 + 절차적 벡터 파츠 렌더링 + Web Audio 기계음/추진기 신스로 초기 용량을 **4MB 이하**로 유지합니다.

## 2. 핵심 게임플레이 루프 및 온보딩

### 2.1 출격–채굴–귀환 루프 (Sortie Extraction Loop)
1. **출격 (Launch — 1클릭):** 모선(Salvage Carrier) 에어록에서 연료(`60s` 기준)와 선체 체력(`100 HP`)을 채우고 우주로 사출됩니다.
2. **탐색 및 와이어 포획 (Tether & Sling):**
   - **좌클릭 유지(또는 모바일 자동 락온 버튼):** 가장 가까운 잔해·화물·폭발 드럼통에 자석 와이어 발사 및 연결.
   - **견인(Tow):** 와이어로 연결한 화물을 모선 회수 구역(Green Tractor Beam)까지 끌고 오면 즉시 정산(Credits).
   - **원심력 투척(Slingshot):** 기체를 회전시켜 화물/바위에 원심력을 실은 뒤 와이어를 놓으면 고속 발사되어 잠긴 컨테이너, 운석, 보안 터렛을 파괴합니다.
3. **심층 구역 도전 (Push-Your-Luck):** 모선에서 멀어질수록 잔해의 가치(`1× → 5×`)가 급등하지만, 전자기 폭풍·레이저 드론·중력 소용돌이 등 위험 요소가 증가합니다.
4. **귀환 및 도킹 (Dock & Upgrade):** 연료가 `0`이 되거나 선체가 파괴되기 전에 모선으로 돌아오면 화물 100%를 **Credits**로 환전하고, 도크에서 추진기·와이어 개수·연료탱크·선체를 업그레이드해 다음 구역으로 진출합니다.

### 2.2 1클릭 즉시 진입 온보딩
- 타이틀 화면은 모선 에어록 바로 밖의 살아 있는 우주 공간이며, 화면 중앙 `LAUNCH` 버튼 1클릭으로 즉시 조종을 시작합니다.
- 출격 직후 `200px` 앞에 황금빛 화물 상자 1개와 모선 회수 빔을 배치하고, 상자 위에 `HOLD CLICK TO TETHER` → 연결 시 모선 방향 화살표에 `DRAG TO CARRIER`라는 3단어 시각 가이드만 띄웁니다. 첫 10초 안에 견인·정산·투척을 자연스럽게 학습합니다.

### 2.3 조작 체계 (Desktop & Mobile)

| 입력 장치 | 추진(이동) | 와이어 발사 / 해제 | 부스터(급가속) | 전체 와이어 끊기 | 일시정지 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 데스크톱 | `W A S D` / 방향키 | 마우스 좌클릭 유지(발사) / 떼기(투척) | `Shift` 또는 `Space` | 우클릭 또는 `Q` | `P` / `Esc` |
| 모바일 터치 | 좌측 플로팅 조이스틱 | 우측 대형 `TETHER` 버튼 (가장 가까운 대상 자동 조준) | 우측 보조 `BOOST` 버튼 | `RELEASE ALL` 버튼 | 상단 `\|\|` |

- **필수 처리:** `Space`/방향키 브라우저 스크롤 방지(`e.preventDefault()`), 와이어 조준 시 대상 오브젝트에 직관적인 락온 브래킷(Lock-on Reticle) 표시.

## 3. 물리 상호작용, 화물, 위험 요소 및 구역 설계

### 3.1 화물 및 상호작용 오브젝트 7종

| 오브젝트 | 질량(Mass) | 기본 가치 (Credits) | 특수 물리 규칙 |
| :--- | :--- | :--- | :--- |
| **Alloy Scrap** | 가벼움 (`1.0`) | 25 | 초반 기본 잔해. 빠르게 휘둘러 투척하기 좋음 |
| **Cryo Canister** | 보통 (`2.2`) | 85 | 강한 충격 시 균열 발생(2회 충돌 시 가치 50% 감소 — 조심스러운 견인 유도) |
| **Armored Vault** | 무거움 (`4.5`) | 300 | 잠겨 있음. 다른 바위나 폭탄을 고속 투척해 외갑을 깨야 회수 가능 |
| **Volatile Fuel Drum** | 보통 (`1.8`) | 0 (무기용) | 투척 후 충돌 시 반경 `180px` 대폭발 — 적 터렛·운석 일소 |
| **Quantum Core** | 매우 무거움 (`6.0`) | 650 | 강한 관성 + 미세한 자기장 펄스 발생. 심층 구역 핵심 목표 |
| **Fuel Cell Pod** | 가벼움 (`1.0`) | 0 (회복용) | 접촉 시 즉시 연료 `+20s` 회복 (탐사 연장) |
| **Repair Nanites** | 가벼움 (`1.0`) | 0 (회복용) | 접촉 시 선체 내구도 `+30 HP` 회복 |

### 3.2 구역(Orbital Zones) 4단계 진행 구조
모선으로부터의 거리(반경 `0 ~ 6,000 px`)에 따라 심리스(Seamless)하게 구역이 전환됩니다.

| 구역명 | 거리 구간 | 가치 배율 | 주요 위험 요소 | 보스/랜드마크 목표 |
| :--- | :--- | :--- | :--- | :--- |
| **Zone 1: Debris Ring** | `0 ~ 1,500 px` | `1.0×` | 부유 운석, 회전 잔해 | 버려진 수송선 컨테이너 해체 |
| **Zone 2: Scrapyard Defense** | `1,500 ~ 3,000 px` | `2.0×` | 고정 레이저 터렛, 추격 미니 드론 | 폭탄 투척으로 3연장 터렛 파괴 후 Vault 회수 |
| **Zone 3: Mag-Storm Belt** | `3,000 ~ 4,500 px` | `3.5×` | 주기적 전자기 돌풍(밀려남), 감전 기뢰 | 돌풍 타이밍을 피해 Quantum Core 2개 회수 |
| **Zone 4: Singularity Wreck** | `4,500 ~ 6,000 px` | `5.0×` | 중심 중력 우물(끌어당김), 중장갑 가디언 드론 | **Titan Reactor Core** 견인 탈출 (`SDK.game.happytime()`) |

### 3.3 모선 도크 영구 업그레이드 (Meta-Progression)

| 업그레이드 | 최대 레벨 | 효과 | 비용 공식 (Credits) |
| :--- | :--- | :--- | :--- |
| **Main Thrusters** | 8 | 추력 +14%, 무거운 화물 견인 시 속도 저하 완화 | `80 * (Lv + 1)^1.45` |
| **Tether Winch** | 6 | 와이어 사거리 +15%, 장력(투척 속도) +12% | `100 * (Lv + 1)^1.5` |
| **Multi-Tether Rig** | 3 | 동시 연결 가능 와이어 수 `1 → 2 → 3 → 4개` | `250 / 800 / 2,200` |
| **Fuel Reserve** | 8 | 최대 연료 시간 `60s → 140s` (+10s/레벨) | `70 * (Lv + 1)^1.4` |
| **Reinforced Hull** | 6 | 최대 체력 `100 → 220 HP`, 충돌 피해 경감 | `90 * (Lv + 1)^1.45` |
| **Salvage Scanner** | 5 | 미니맵 레이더 범위 확장 + 희귀 유물 방향 표시 | `120 * (Lv + 1)^1.5` |

## 4. 타격감 및 시청각 연출("Game Juice")

1. **탄성 와이어 장력 시각화:** 와이어가 팽팽하게 당겨질수록 색상이 시안(`#2DD4BF`) → 황색(`#F59E0B`) → 적색(`#EF4444`)으로 변하며 미세하게 진동해, 놓았을 때의 투척 위력을 직관적으로 체감하게 합니다.
2. **충돌 히트스톱 & 파편:** 투척한 잔해가 적 터렛이나 잠긴 금고에 고속 충돌하면 `45ms` 히트스톱 + 금속 불꽃 파티클 16개 + 충격파 링 + 동적 스크린 쉐이크가 발동합니다.
3. **모선 정산 캐시 레지스터 쾌감:** 회수 빔 안에 화물이 빨려 들어가면 빔이 밝게 점멸하며 `+300 CR` 텍스트가 팝업되고, 연속 납품 시 콤보 음계(Pitch-up)가 울립니다.
4. **추진기 입자 & 기계음 Web Audio:** 가속 시 주황색 플라즈마 분사 파티클과 로우패스 필터 노이즈 추진음, 와이어 발사 시 금속 래칫(Ratchet) 클릭음, 폭발 시 서브베이스 펀치를 절차적으로 합성합니다.

## 5. 수익화 및 크레이지게임즈 광고 QA 준수 규격

크레이지게임즈 [Advertisement Requirements](https://docs.crazygames.com/requirements/ads/)를 100% 준수합니다.

### 5.1 광고 배치 매트릭스

| 광고 유형 | 노출 시점 | 조건 및 제한 | 비광고 대안 (필수) |
| :--- | :--- | :--- | :--- |
| **Midgame Ad** | 도크 정산 완료 후 `LAUNCH SORTIE` 클릭 시 | 2~3회 출격마다 자연스러운 전환 시점에 호출(SDK가 최대 3분당 1회 자동 페이싱). 업그레이드 구매·설정·일시정지 클릭 시 호출 **절대 금지**. | 해당 없음 |
| **Rewarded Ad #1** | 연료 소진/파괴 시 (`EMERGENCY TOW`) | 화물을 100 Credits 이상 매달고 실패했을 때, 출격당 최대 1회 제안. 현재 화물을 잃지 않고 모선으로 긴급 견인. **직후 Midgame 광고 연속 호출 금지.** | 보유 Credits의 20%(최소 100 CR) 수수료 지불 또는 동일 스타일의 `ABANDON CARGO` 버튼 |
| **Rewarded Ad #2** | 대량 정산/신규 구역 최초 달성 결과 화면 (`2× PAYOUT`) | 해당 출격 정산 금액이 300 CR 이상일 때 1회 제안. | 동일 크기·폰트·색상의 `CLAIM 1×` 버튼 상시 제공 |
| **Rewarded Ad #3** | 도크 준비 화면 (`OVERDRIVE MAGNET` 1회 출격 버프) | 출격 전 일시정지된 도크 화면에서만 표시(전투/비행 중 노출 금지). 다음 출격 1회 동안 자석 사거리 +35% 및 연료 +15s. | `150 Credits`로 동일 버프 구매 가능 |

### 5.2 QA 반려 방지 안전장치
- **다크 패턴 금지:** `CLAIM 1×`, `ABANDON CARGO` 등 광고를 보지 않는 선택지는 광고 버튼과 동일한 크기·폰트·대비로 즉시 클릭 가능해야 합니다.
- **광고 아이콘 표기:** 모든 보상형 광고 버튼에 비디오 아이콘 + `Ad` 라벨을 명시합니다.
- **Basic Launch & AdBlock 대응:** 광고 비활성화 또는 `adError` 시 절대 멈추지 않고 즉시 정상 흐름으로 복귀하며, 먹통 보상형 버튼이 남지 않도록 `Ad unavailable` 안내와 Credits 대안 버튼만 깔끔하게 유지합니다.
- **광고 요청 중 UI 차단:** `requestAd()` 호출부터 `adFinished`/`adError`까지 입력 차단 스피너를 띄우고 `adStarted`에서 오디오 음소거 및 물리 정지, 종료 시 복구합니다.

## 6. UI/UX, 반응형 레이아웃 및 현지화 규격

- **논리 해상도:** `1280 × 720` (16:9). 데스크톱 비전체화면(`821×462`, `907×510`), 전체화면(`1920×1080`), 모바일(`800×450`) 및 `devicePixelRatio: 1`에서 깨짐 없이 읽히는 굵은 인더스트리얼 산세리프 폰트(본문 `18px+`, 수치 `22px+`)를 사용합니다.
- **HUD 구성:**
  - 상단 좌측: 연료 게이지(남은 시간 15초 이하 시 경고 점멸), 선체 HP 바, 현재 적재 화물 가치(`TOWING: 420 CR`).
  - 상단 우측: 보유 Credits, **음소거 토글 버튼(필수)**, 일시정지 버튼.
  - 우측 하단: 원형 미니맵 레이더(모선 위치, 근접 희귀 유물, 위험 구역 경계 표시).
- **금지 요소:** 커스텀 전체화면 버튼 금지, 외부 게임 홍보 및 앱스토어 링크 금지.
- **언어 및 등급:** 영어(English) 기본 필수(`SDK.user.systemInfo.locale` 기반 로케일 감지 및 영어 폴백), 비폭력 기계 파괴 연출로 **PEGI 12** 준수.

## 7. 기술 아키텍처 및 2D 물리 엔진 스펙

### 7.1 주사율 독립 2D 강체 + 스프링 와이어 물리 (`PhysicsWorld.ts`)
외부 무거운 물리 라이브러리 없이 약 300줄 내외의 결정론적 고정 타임스텝 물리 엔진을 직접 구현해 번들 크기와 60Hz/144Hz/165Hz 일관성을 완벽히 제어합니다.
- **고정 타임스텝:** `FIXED_DT = 1 / 60`, 누적기 상한 `MAX_FRAME_DT = 0.05s`.
- **와이어 스프링-댐퍼 공식 (Hooke's Law + Damping):**
  - 두 강체(플레이어 기체 $A$, 연결 오브젝트 $B$) 사이의 거리 $d = \|\mathbf{p}_B - \mathbf{p}_A\|$가 자연 길이 $L_0$를 초과할 때만 장력(Tension) 적용(밀어내지 않는 밧줄 특성):
  - $\mathbf{F}_{\text{spring}} = k \cdot (d - L_0) \cdot \hat{\mathbf{n}} + c \cdot ((\mathbf{v}_B - \mathbf{v}_A) \cdot \hat{\mathbf{n}}) \cdot \hat{\mathbf{n}}$
  - 질량 역수($1/m_A$, $1/m_B$)에 비례해 양쪽 속도를 갱신하므로, **무거운 Quantum Core를 끌면 플레이어 기체가 실제로 묵직하게 끌려가는 자연스러운 반작용**이 자동 구현됩니다.
- **원심력 투척 보너스:** 와이어 해제 순간 오브젝트의 접선 속도가 임계치(`260 px/s`) 이상이면 `SLING_BOOST = 1.25×` 및 투척 상태 플래그(`isProjectile = true`)를 `1.5s` 부여해 적 터렛·잠긴 금고 파괴 판정을 트리거합니다.
- **공간 분할(Spatial Grid):** 월드 반경 `6,000 px` 내 수백 개 잔해의 충돌 검사를 `O(N)`에 가깝게 유지하기 위해 `256 px` 셀 단위 공간 해시 그리드와 오브젝트 풀링을 적용합니다.

### 7.2 프로젝트 디렉토리 구조
```text
orbital-tether-salvage/
├── index.html                   # CrazyGames SDK v3 <script> 최상단 로드
├── package.json
├── tsconfig.json
├── vite.config.ts               # base: './' 상대 경로 빌드 필수
├── README.md
├── .gitignore
└── src/
    ├── main.ts                  # SDK.init() -> SaveManager.load() -> Engine.start()
    ├── core/
    │   ├── Engine.ts            # 60Hz Fixed-Timestep + 16:9 ResizeObserver + Camera Lerp
    │   ├── InputManager.ts      # 키보드 + 마우스 조준 + 모바일 자동 락온 터치
    │   ├── AudioManager.ts      # Web Audio 추진기/래칫/충돌/정산 신스 + 음소거 연동
    │   └── SaveManager.ts       # CrazyGames SDK.data 래퍼 + offline localStorage 폴백
    ├── sdk/
    │   └── CrazyGamesAdapter.ts # SDK v3 래퍼 (local / crazygames / disabled / AdBlock)
    ├── physics/
    │   ├── PhysicsWorld.ts      # 강체 적분, 원/다각형 충돌, 공간 해시 그리드
    │   └── TetherConstraint.ts  # 밧줄 장력·감쇠·원심력 투척 판정
    ├── game/
    │   ├── WorldGenerator.ts    # 4개 구역(Zone 1~4) 절차적 배치 및 리스폰
    │   ├── Carrier.ts           # 모선 에어록, 회수 트랙터 빔, 정산 처리
    │   ├── Hazards.ts           # 레이저 터렛, 추격 드론, 전자기 돌풍, 중력 우물
    │   └── data/                # cargo.ts, upgrades.ts, zones.ts, locales.ts
    └── ui/
        ├── WorldRenderer.ts     # 산업용 벡터 기체, 와이어 장력 글로우, 레이더 HUD
        └── DockOverlay.ts       # 업그레이드 도크, 정산/긴급견인 모달, 광고 스피너
```

## 8. CrazyGames HTML5 SDK v3 연동 명세

[CrazyGames SDK v3 공식 문서](https://docs.crazygames.com/sdk/intro/) 규격을 따릅니다.
1. **초기화:** `<head>` 최상단에 `<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>` 삽입 후 `await window.CrazyGames.SDK.init()` 완료 대기.
2. **라이프사이클:** 로딩 중 `loadingStart()` / `loadingStop()`, 우주 비행 및 탐사 중 `gameplayStart()`, 모선 도크·일시정지·정산 모달·긴급 견인 화면 진입 시 `gameplayStop()`, Zone 4 `Titan Reactor Core` 회수 및 최고 정산 기록 경신 시 `happytime()` 호출.
3. **광고 처리:** `SDK.ad.requestAd("midgame" | "rewarded", callbacks)` 호출 시 입력 차단 스피너 표시, `adStarted`에서 오디오 음소거 및 물리 정지, `adFinished` 및 `adError`에서 해제·복구.
4. **클라우드 세이브:** 키 `orbital_tether_save_v1`에 보유 Credits, 업그레이드 레벨, 도달 최고 구역, 총 회수 유물, 음소거 설정을 JSON 문자열로 `SDK.data.setItem()` / `getItem()`에 저장.

## 9. 개발 마일스톤 및 CrazyGames QA 체크리스트

### 9.1 에이전트 구현 마일스톤
1. **Milestone 1 (Physics Toy Core):** Vite + TS 세팅, 60Hz 고정 타임스텝 2D 강체·스프링 와이어 물리, 기체 추력, 잔해 견인 및 원심력 투척 구현.
2. **Milestone 2 (Extraction Loop & Zones):** 모선 회수 빔 및 정산 시스템, 연료/체력 루프, 화물 7종, Zone 1~4 위험 요소(터렛·드론·돌풍·중력 우물), Web Audio SFX 및 장력/파편 연출 구현.
3. **Milestone 3 (Dock Meta & Mobile):** 영구 업그레이드 도크 6종, 멀티 와이어(최대 4줄), 레이더 미니맵, 영어/로케일 시스템, 모바일 자동 락온 터치 UI 구현.
4. **Milestone 4 (SDK v3 & QA Hardening):** `CrazyGamesAdapter.ts` 통합, AdBlock/광고 비활성화 폴백 테스트, `144Hz` 물리 안정성 검증, `821×462` 가독성 검증, `dist/` ZIP 패키징.

### 9.2 최종 QA 통과 체크리스트
- [ ] 초기 다운로드 20MB 이하, 전체 250MB 이하, 파일 수 1,500개 이하, 모든 에셋이 상대 경로(`./`)인가?
- [ ] 60Hz와 144Hz 환경에서 추진 속도, 와이어 탄성 장력, 연료 감소 속도가 완전히 동일한가?
- [ ] `821×462`, `907×510`, `1920×1080`, `800×450` 화면에서 레이더·게이지·도크 버튼이 겹치거나 잘리지 않는가?
- [ ] 1클릭 출격 후 10초 이내에 화물을 낚아채 모선에 납품하는 첫 성공 경험을 제공하는가?
- [ ] 커스텀 풀스크린 버튼, 외부 게임 링크, 앱스토어 링크가 완전히 없는가?
- [ ] 영어 UI가 기본 적용되며 PEGI 12 기준을 준수하는가?
- [ ] AdBlock 활성화 및 Basic Launch(광고 비활성화) 상태에서 멈춤이나 먹통 보상형 버튼이 없는가?
- [ ] 보상형 광고의 `CLAIM 1×`, `ABANDON CARGO` 버튼이 광고 버튼과 동등한 스타일로 즉시 노출되는가?
- [ ] CrazyGames Preview Tool에서 `loadingStart/Stop`, `gameplayStart/Stop`, `requestAd`, `SDK.data` 이벤트가 정상 기록되는가?
