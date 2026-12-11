# dpeek

Xamarin.Forms XAML 화면을 빌드 없이 PDA 크기로 미리 보는 웹 앱.

- 폴더를 연결하면(Chrome/Edge PC) `.xaml` 파일을 브라우저 안에서만 읽고, 저장할 때마다 다시 그립니다.
- 파일·옵션·연결한 폴더는 어디에도 저장하지 않습니다. 페이지를 열 때마다 새로 시작합니다.
- 미리보기는 CSS 레이아웃으로 그린 근사치입니다. 실제 기기와 다르면 **보정** 탭에서 맞출 수 있고,
  바꾼 값(기기 이름 + 값)만 수집해 기본값을 개선하는 데 씁니다.

## 구조

| 폴더 | 내용 |
| --- | --- |
| `packages/engine` | XAML 해석·렌더링 (UI와 분리). 기본값은 `profiles/*.json`, 기기 목록은 `devices/devices.json` |
| `packages/web` | 화면 (Vite) |
| `packages/calib` | Cloudflare Worker: 정적 파일 + `POST /api/calibration` → GitHub에 커밋 |

## 개발

```bash
npm install
npm run dev        # http://localhost:5173  (?sample 을 붙이면 샘플로 시작)
npm test           # engine + calib 테스트
npm run build      # packages/web/dist
```

## 배포 (Cloudflare)

1. 보정값은 비공개 저장소 `HongGeunPark/dpeek-calibration`에 쌓입니다 (`wrangler.jsonc`의 `GITHUB_REPO`).
2. GitHub에서 그 저장소만 고른 fine-grained 토큰(Contents: Read and write)을 만들고
   `npx wrangler secret put GITHUB_TOKEN` 으로 넣습니다. 토큰은 코드나 채팅에 붙여넣지 않습니다.
3. `npm run build && npx wrangler deploy`

수집되는 파일: `calibration/YYYY-MM/<uuid>.json` — `{ v, date(일 단위), device, profile, changes: { key: { from, to } } }`.
IP, 브라우저 정보, XAML 내용, 파일 이름은 저장하지 않습니다.
