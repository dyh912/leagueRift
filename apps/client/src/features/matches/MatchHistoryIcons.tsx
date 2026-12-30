import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

function Icon({ size = 16, children, ...props }: IconProps) {
  return <svg
    viewBox="0 0 16 16"
    width={size}
    height={size}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    {...props}
  >{children}</svg>;
}

export function FilterIcon(props: IconProps) {
  return <Icon {...props}><path d="M2.25 3.25h11.5M4.25 8h7.5m-5.25 4.75h3.5"/></Icon>;
}

export function ClearIcon(props: IconProps) {
  return <Icon {...props}><path d="m4 4 8 8m0-8-8 8"/></Icon>;
}

export function ChevronLeftIcon(props: IconProps) {
  return <Icon {...props}><path d="m9.75 3.25-4.5 4.75 4.5 4.75"/></Icon>;
}

export function ChevronRightIcon(props: IconProps) {
  return <Icon {...props}><path d="m6.25 3.25 4.5 4.75-4.5 4.75"/></Icon>;
}

export function RefreshIcon(props: IconProps) {
  return <Icon {...props}><path d="M13 5.75V2.5m0 0H9.75M13 2.5A5.25 5.25 0 1 0 13.3 9"/></Icon>;
}

export function ImageIcon(props: IconProps) {
  return <Icon {...props}><rect x="2.25" y="2.75" width="11.5" height="10.5" rx="1.5"/><circle cx="5.25" cy="6" r="1"/><path d="m3.25 11 2.5-2.5 2.25 2 1.5-1.5 3.25 3.25"/></Icon>;
}

export function InfoIcon(props: IconProps) {
  return <Icon {...props}><circle cx="8" cy="8" r="5.75"/><path d="M8 7.25v3.5M8 5.25h.01"/></Icon>;
}
