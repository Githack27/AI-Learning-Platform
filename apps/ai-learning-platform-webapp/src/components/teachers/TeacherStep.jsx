import { Field, SelectField } from '../ui/Field.jsx'

export default function TeacherStep({ options, details, change, errors }) {
  return (
    <>
      <SelectField
        label="Board of education"
        required
        allowSearch
        options={options.education_boards}
        placeholder="Select your education board"
        value={details.education_board_id}
        onChange={(event) => change({ education_board_id: Number(event.target.value) })}
        error={errors['profile.details.education_board_id']}
      />
      <SelectField
        label="Subject you teach"
        required
        allowSearch
        options={options.subjects}
        placeholder="Select your teaching subject"
        value={details.subject_id}
        onChange={(event) => change({ subject_id: Number(event.target.value) })}
        error={errors['profile.details.subject_id']}
      />
      <Field
        label="Institute"
        optional
        autoComplete="organization"
        maxLength={200}
        value={details.institution_name ?? ''}
        onChange={(event) => change({ institution_name: event.target.value })}
        error={errors['profile.details.institution_name']}
      />
    </>
  )
}
