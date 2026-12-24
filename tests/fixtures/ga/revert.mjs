// 【Analytics】Google アナリティクスのタグ（2026-12-24：ユーザーが GitHub で index.html の <head> に追加した 7 行）を外す
//   （= SyBlue の版の index.html へ）。revertUX の最初に呼ぶ（既存テストの md5 の期待値は変えない）
export const GA_BLOCK = [
  '  <script async src="https://www.googletagmanager.com/gtag/js?id=G-TKL5WQJBSB"></script>',
  '  <script>',
  '    window.dataLayer = window.dataLayer || [];',
  '    function gtag(){dataLayer.push(arguments);}',
  "    gtag('js', new Date());",
  "    gtag('config', 'G-TKL5WQJBSB');",
  '  </script>',
].join('\n') + '\n';
export const revertGA = (s) => (typeof s === 'string' ? s.replace(GA_BLOCK, '') : s);
