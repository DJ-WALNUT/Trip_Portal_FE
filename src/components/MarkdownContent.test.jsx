import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import MarkdownContent from './MarkdownContent';

const html = (text) => render(<MarkdownContent>{text}</MarkdownContent>).container.innerHTML;

describe('MarkdownContent', () => {
  it('마크다운 문법을 렌더링한다', () => {
    const { container } = render(
      <MarkdownContent>{'## 안내\n\n- **첫째**\n- 둘째\n\n| 항목 | 내용 |\n|---|---|\n| 시간 | 3분 |'}</MarkdownContent>
    );
    expect(container.querySelector('h2').textContent).toBe('안내');
    expect(container.querySelectorAll('li')).toHaveLength(2);
    expect(container.querySelector('strong').textContent).toBe('첫째');
    expect(container.querySelector('table')).not.toBeNull();
  });

  describe('기존 일반 텍스트 게시물', () => {
    it('줄바꿈 한 번도 줄바꿈으로 유지한다', () => {
      const { container } = render(<MarkdownContent>{'첫째 줄\n둘째 줄\n셋째 줄'}</MarkdownContent>);
      expect(container.querySelectorAll('br')).toHaveLength(2);
    });

    it('맨 앞 들여쓰기를 코드 블록으로 바꾸지 않는다', () => {
      expect(html('안내\n\n    들여쓴 문장')).not.toContain('<pre');
    });

    it('물결표 한 개는 취소선이 되지 않는다', () => {
      expect(html('10:00~12:00, 3일~5일')).not.toContain('<del');
      expect(html('~~취소~~')).toContain('<del');
    });

    it('본문 속 URL은 새 탭 링크가 된다', () => {
      const { container } = render(<MarkdownContent>{'신청: https://forms.gle/abc 참고'}</MarkdownContent>);
      const a = container.querySelector('a');
      expect(a.getAttribute('href')).toBe('https://forms.gle/abc');
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    });

    it('HTML 태그는 해석하지 않는다', () => {
      const { container } = render(<MarkdownContent>{'<script>alert(1)</script><b>굵게</b>'}</MarkdownContent>);
      expect(container.querySelector('script')).toBeNull();
      expect(container.querySelector('b')).toBeNull();
    });
  });
});
