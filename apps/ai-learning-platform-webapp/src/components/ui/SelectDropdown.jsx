import Dropdown from './dropdown/Dropdown.jsx'

/** Controlled single selection. onChange receives the option's value (or id), or null. */
export default function SelectDropdown(props) {
  return <Dropdown {...props} multiple={false} />
}
