// Each illustration is decorative. The original message remains the accessible content.
const marks: Record<string, string> = {
  resources: "M5 7h13l4 5h21v27H5z M5 18h38 M15 26h18 M15 32h10",
  recruitment: "M10 8h28v34H10z M17 4v8m14-8v8M10 18h28 M20 30h8",
  startups: "M9 32l11-11 7 7 14-18 M29 10h12v12 M8 39h33",
  blog: "M6 9q10-3 18 3 8-6 18-3v29q-10-3-18 3-8-6-18-3z M24 12v29 M11 18l7 1 M11 25l7 1",
  mentors: "M5 7h30v22H17L8 36v-7H5z M13 15h14 M13 22h8 M35 17h8v20h-4v6l-8-6h-9",
  sponsors: "M24 13a13 13 0 1 0 0 22 13 13 0 1 0 0-22 M24 13a13 13 0 0 0 0 22 13 13 0 0 0 0-22",
};

export function PublicEmpty({ page, children }: { page: string; children: string }) {
  return (
    <div className="public-empty">
      <svg
        width="48"
        height="48"
        viewBox="0 0 48 48"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={marks[page]} />
      </svg>
      <p>{children}</p>
    </div>
  );
}
