import Dropdown from './dropdown/Dropdown.jsx'

/** Controlled multiple selection. onChange receives an array of option values (or ids). */
export default function MultiSelectDropdown(props) {
  return <Dropdown {...props} multiple />
}
