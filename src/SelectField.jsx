import { ChevronDown } from "lucide-react";

export function SelectField({ children, ...props }) {
	return (
		<span className="selectField">
			<select {...props}>{children}</select>
			<ChevronDown size={16} aria-hidden="true" />
		</span>
	);
}
