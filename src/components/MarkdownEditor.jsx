import { useState } from 'react';
import MarkdownContent from './MarkdownContent';
import './MarkdownEditor.css';

const HINT = '마크다운 문법을 쓸 수 있습니다. # 제목, **굵게**, - 목록, [링크](https://...), > 인용, --- 구분선';

// 관리자 글쓰기용 본문 입력칸: 작성 / 미리보기 전환 (.segmented 스타일은 AdminCommon.css)
export default function MarkdownEditor({ id, name, value, onChange, label = '내용' }) {
  const [mode, setMode] = useState('write');

  return (
    <div className="ui-field field md-editor">
      <div className="md-editor__head">
        <label className="field__label" htmlFor={id}>{label}</label>
        <div className="segmented md-editor__tabs" role="radiogroup" aria-label={`${label} 보기 방식`}>
          <label className="segmented__item">
            <input type="radio" name={`${id}-mode`} value="write" checked={mode === 'write'} onChange={() => setMode('write')} />
            <span>작성</span>
          </label>
          <label className="segmented__item">
            <input type="radio" name={`${id}-mode`} value="preview" checked={mode === 'preview'} onChange={() => setMode('preview')} />
            <span>미리보기</span>
          </label>
        </div>
      </div>

      {mode === 'write' ? (
        <textarea id={id} name={name} value={value} onChange={onChange} />
      ) : (
        <div className="md-editor__preview">
          {value?.trim()
            ? <MarkdownContent>{value}</MarkdownContent>
            : <p className="md-editor__empty">작성된 내용이 없습니다.</p>}
        </div>
      )}
      <p className="field__hint">{HINT}</p>
    </div>
  );
}
