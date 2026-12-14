import type { ClarificationOption, ClarificationPayload } from '../types'

interface Props {
  clarify: ClarificationPayload
  answeredOption: string | null
  disabled: boolean
  onAnswer: (clarify: ClarificationPayload, option: ClarificationOption) => void
}

export function ClarifyCard({ clarify, answeredOption, disabled, onAnswer }: Props) {
  const answered = answeredOption
    ? clarify.options.find((option) => option.id === answeredOption)
    : undefined

  return (
    <div className="clarify">
      <div className="q">需要你确认：{clarify.question}</div>
      {answered ? (
        <div className="answered">已选择：{answered.label}</div>
      ) : (
        <div className="options">
          {clarify.options.map((option) => (
            <button
              key={option.id}
              type="button"
              disabled={disabled}
              onClick={() => onAnswer(clarify, option)}
            >
              <span>
                {option.label}
                {option.id === clarify.default_option_id ? '（默认）' : ''}
              </span>
              <small>{option.interpretation}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
