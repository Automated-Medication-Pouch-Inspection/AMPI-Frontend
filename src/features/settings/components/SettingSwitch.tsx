import { Switch } from 'antd';
import { useId } from 'react';

/** 설정 한 줄: 이름·설명과 스위치. 누르면 바로 적용된다. 켜짐/꺼짐을 글자로도 보여 준다(색만으로 구분하지 않음). */
export function SettingSwitch({ label, help, checked, onChange }: { label: string; help: string; checked: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <div className="setting-row">
      <div>
        <label htmlFor={id}>{label}</label>
        <p className="muted small" id={`${id}-help`}>{help}</p>
      </div>
      <span className="setting-control">
        <span className="muted small" aria-hidden="true">{checked ? '켜짐' : '꺼짐'}</span>
        <Switch id={id} checked={checked} onChange={onChange} aria-describedby={`${id}-help`} />
      </span>
    </div>
  );
}
