# 기억해 둘 참고 자료

## 스킬 모음 (사용자가 추천, 2026-12-05)

### awesome-claude-video-skills
- https://github.com/zhuyansen/awesome-claude-video-skills
- Claude Code·Codex 등 코딩 에이전트용 **영상 제작 스킬/툴킷** 큐레이션 목록.
- 전체 필터링 가능한 목록: https://agentskillshub.top/best/claude-video-skills/
- 분류: 프레임워크·툴킷 / 프로모·데모 / 설명 영상 / 편집 / 쇼츠·소셜 / 아바타 /
  스토리·애니메이션 / 모션그래픽 / 스크립트·학습 / 뮤직비디오
- 영상 관련 작업 요청이 오면 먼저 이 목록에서 맞는 스킬을 찾아볼 것.
- 눈여겨볼 항목 예: remotion-dev/skills(Remotion 공식), heygen-com/hyperframes(HTML→MP4),
  vincentsch/explainroo(설명 영상), adithya-s-k/manim_skill(Manim 수학 애니메이션),
  calesthio/OpenMontage(에이전트 영상 제작 파이프라인), iart-ai/motion-skills(모션그래픽)

### img2threejs — 이미지 → 3D 모델
- https://github.com/img2threejs/img2threejs (Apache-2.0)
- 참조 이미지 한 장 속 물체/캐릭터를 **절차적 Three.js 모델(TypeScript)** 로 재구성.
  3D 모델링 파일이 필요할 때 이 스킬을 쓸 것.
- 설치: `npx --yes img2threejs@latest install` → 확인: `npx --yes img2threejs@latest doctor`
- 사용: 이미지 경로를 주고 `/img2threejs` 실행
  (예: "./reference.png 의 물체를 절차적 Three.js 모델로 재구성해줘")
- 산출물: `create<Object>Model(spec, options)` 팩토리(THREE.Group 반환), ObjectSculptSpec JSON,
  렌더 이미지 및 참조-렌더 비교 시트. 피벗·소켓·콜라이더 포함이라 애니메이션 가능.
- 주의: 기본 산출물은 **코드**이지 메시 파일이 아님. GLB 파일이 필요하면 별도 플러그인
  `img2glb`(호스팅된 TRELLIS 서비스 사용)를 추가 설치해야 함.
- 요구사항: Node.js 18+, Git, Python 3.10+
