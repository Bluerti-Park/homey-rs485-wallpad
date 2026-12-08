# RS485 Wallpad (Korea) — Homey app

한국 아파트 월패드(RS485)를 **EW11 게이트웨이를 통해 Homey 에서 직접 제어**하는 커뮤니티 앱.

```
한국 아파트 월패드 RS485 버스  ──  EW11 (RS485 ↔ Wi-Fi/Ethernet, TCP 서버 모드)  ──  Homey (로컬 TCP, 이 앱)
```

- 클라우드·MQTT 브로커·Home Assistant 가 **필요 없다**. 앱이 EW11 의 TCP 포트(기본 8899)에 직접 접속해 프레임을 해석한다.
- Homey Pro 계열(로컬 앱 실행)만 지원. Homey Cloud 는 집 LAN 의 EW11 에 접속할 수 없어 불가.

## 지원 범위 (중요)
RS485 는 물리 계층만 공통이고, **프로토콜은 제조사·단지마다 다르다.** 이 앱은 Home Assistant 의
[homenet2mqtt](https://github.com/wooooooooooook/homenet2mqtt) `homenet_bridge` yaml 설정을 읽어 동작한다.

| 프로토콜 | 상태 |
|---|---|
| 이지빌(Ezville, GS 자이) — `F7` 헤더 + `xor_add` 체크섬 | **실제 단지에서 검증** |
| 그 밖의 월패드(삼성 SDS, 코맥스, 코콤, 베스틴 …) | 미지원 (체크섬/푸터 방식이 달라 엔진 확장 필요) |

내 단지가 다르면 앱 설정의 YAML 칸에 본인 설정을 붙여넣을 수 있으나, 위 표의 방식(F7 + xor_add, footer 없음)만 해석된다.

## 준비물
- EW11(또는 호환 RS485↔TCP 변환기): **TCP 서버 모드, 투명 전송, 월패드와 같은 보레이트(보통 9600 8N1)**
- EW11 의 **고정 IP** (DHCP 면 IP 가 바뀌어 연결이 끊긴다)
- 앱 설정에 EW11 IP / 포트 입력 후 기기 추가

## 지원 기기 (이지빌 기준)
| 기기 | Homey 드라이버 | 비고 |
|---|---|---|
| 조명 | 월패드 조명 | |
| 콘센트 | 월패드 콘센트 (켜기/끄기 + 소비전력) | 전력 값의 첫 자리는 상태 플래그라 제외 |
| 난방 | 월패드 난방 (켜기/끄기, 목표·현재 온도, 외출) | 정수 단위만, 온도 설정 시 난방 자동 ON |
| 검침 | 월패드 검침 (전력/전력량/수도/가스, 월패드 시각·오차) | 수도·가스는 1분마다 갱신 요청 |
| 엘리베이터 | 엘리베이터 호출 (버튼) | |
| 가스밸브 | 가스 밸브 (잠그기 버튼) | **차단만**, 열기는 지원하지 않음 |
| 도어폰 | 도어폰 벨 (알람) | 벨 감지만. **문 열기는 의도적으로 구현하지 않음** |

플로우 카드: EW11 연결 끊김/복구, 도어폰 벨, EW11 연결 조건, 월패드 시계 오차 조건, 난방 외출 모드 액션.

## 알아둘 점
- EW11 은 클라이언트 2개 이상 동시 접속이 가능했다(Home Assistant 애드온과 공존 확인). 다만 두 쪽이 동시에 **명령**을 보내면 버스에서 충돌할 수 있다.
- 월패드 마스터가 장치를 순차 폴링하는 버스라, 명령은 대상 장치 폴링 직후 약 300–700ms 구간에서만 먹는다. 그래서 그 구간에 반복 전송하고 ack 가 오면 멈춘다(명령 반영에 1~3초).
- yaml 의 `offset` 은 헤더(F7)를 0으로 센다.
- 비공식 앱이다. 월패드·건설사·Athom 과 무관하며, 가스 차단·엘리베이터 등 실물 제어는 본인 책임으로 사용한다.

## 문제 해결
| 증상 | 확인할 것 |
|---|---|
| 기기가 "EW11 연결 끊김 — 재접속 중" | EW11 전원/Wi-Fi, 설정의 IP·포트(기본 8899). 앱은 끊겨도 포기하지 않고 계속 재접속한다 |
| 연결은 되는데 상태가 안 들어옴 | EW11 의 보레이트/패리티가 버스와 같은지(이지빌: 9600 8N1), 투명 전송 모드인지 |
| IP 가 가끔 바뀌어 끊김 | 공유기에서 EW11 고정 IP 할당 |
| 명령이 가끔 무시됨 | 같은 버스를 쓰는 다른 클라이언트(Home Assistant 애드온 등)의 동시 명령과 충돌했을 수 있음 |
| 일부 기기만 안 보임 | 단지마다 기기 주소가 다르다. 버스를 수신해 `[장치종류, 방/장치번호, 명령]` 을 확인하고 YAML 을 맞춘다 |

## 참고 문서·출처
이 앱의 설정 형식(`homenet_bridge` yaml)과 이지빌 프로토콜 정보는 Home Assistant 용
[homenet2mqtt](https://github.com/wooooooooooook/homenet2mqtt) 프로젝트의 문서와 갤러리를 참고했다.
프로토콜 사실(패킷 구조, 기기 코드)은 이 프로젝트와 사용자 단지의 실제 버스 수신으로 교차 검증했으며,
앱 코드는 Homey 용으로 새로 작성했다(해당 프로젝트의 소스 코드를 복사하지 않음).

- 이지빌(자이) 프로토콜: [docs/manufacturers/ezville.md](https://github.com/wooooooooooook/homenet2mqtt/blob/main/docs/manufacturers/ezville.md)
- 다른 제조사 프로토콜 정리(삼성 SDS, 코맥스, 코콤, 베스틴 …): [docs/manufacturers](https://github.com/wooooooooooook/homenet2mqtt/tree/main/docs/manufacturers)
- yaml 설정 레퍼런스: [docs/config](https://github.com/wooooooooooook/homenet2mqtt/tree/main/docs/config)
- 프리셋 갤러리: [gallery/ezville](https://github.com/wooooooooooook/homenet2mqtt/tree/main/gallery/ezville)

## 개발
```
npm install
npm test                 # 단위 테스트(가짜 EW11 + 실제 버스 캡처 fixture)
npx homey app validate -l publish
npx homey app run
```
