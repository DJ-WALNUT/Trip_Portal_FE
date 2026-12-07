import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import './MarkdownContent.css';

// 마크다운 도입 전에 작성된 일반 텍스트 게시물도 예전처럼 보이도록 하는 설정
// - 줄바꿈 한 번도 그대로 줄바꿈 (remark-breaks)
// - 맨 앞 공백 4칸 들여쓰기를 코드 블록으로 바꾸지 않음 (코드는 ``` 로만)
function remarkNoIndentedCode() {
  const data = this.data();
  (data.micromarkExtensions ||= []).push({ disable: { null: ['codeIndented'] } });
}

const REMARK_PLUGINS = [
  // singleTilde: false → "10:00~12:00" 같은 물결표가 취소선이 되지 않음 (~~취소선~~만 인정)
  [remarkGfm, { singleTilde: false }],
  remarkBreaks,
  remarkNoIndentedCode,
];

// react-markdown이 넘기는 node(AST)는 DOM 속성으로 내려가지 않게 뺀다
function withoutNode(props) {
  const rest = { ...props };
  delete rest.node;
  return rest;
}

const COMPONENTS = {
  // 외부 링크는 새 탭으로
  a: (props) => {
    const external = /^https?:\/\//i.test(props.href || '');
    return (
      <a
        {...withoutNode(props)}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      />
    );
  },
  img: (props) => <img {...withoutNode(props)} alt={props.alt || ''} loading="lazy" />,
  table: (props) => (
    <div className="md-content__table-wrap"><table {...withoutNode(props)} /></div>
  ),
};

// 공지사항·설문조사 본문 렌더러. HTML 태그는 해석하지 않고 글자 그대로 보여준다.
export default function MarkdownContent({ children, className = '' }) {
  return (
    <div className={`md-content ${className}`.trim()}>
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={COMPONENTS}>
        {String(children ?? '')}
      </ReactMarkdown>
    </div>
  );
}
