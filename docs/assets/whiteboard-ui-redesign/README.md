# Warm Whiteboard redesign visual evidence

All captures use the same synthetic Chinese resume, job description, provider state and application data. No private resume content or credentials are included.

- **Before:** merged baseline revision `98756c6` (after PR #23 and the print-route additions).
- **After:** the head revision of this redesign PR, captured from its optimized production build.
- **Desktop light:** 1440 × 1000, directories `before-98756c6/` and `after/`.
- **Mobile light:** 390 × 844, directories `before-mobile-98756c6/` and `after-mobile/`.
- **Desktop dark:** 1440 × 1000, directory `after-dark/`; the capture also exercises the actual theme toggle before returning to dark mode.
- **Routes:** `/`, `/dashboard`, `/tailor`, `/resumes/master-001`, `/builder?id=master-001`, `/resumes/master-001/cover-letter`, `/tracker`, `/settings`, `/resume-wizard`, plus the generated ATS/diff review on `/tailor`.

The capture harness intercepts all `/api/v1/*` requests. The final passes reported no browser page errors and no page-level horizontal overflow. Tracker stage navigation intentionally scrolls inside its own region. Actual resume paper and print/PDF templates remain independent of the workbench theme.
