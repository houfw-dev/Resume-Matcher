# Overall UI redesign visual evidence

All captures use the same synthetic Chinese resume/application fixtures, the light theme, and a fresh browser context with the same local storage keys. No private resume or credential data appears in these images.

- **Before:** revision `0e27a4e` (`main` baseline after PR #22).
- **After:** the head revision of this redesign PR, from its optimized production build.
- **Desktop:** 1440 × 1000 CSS pixels, directories `before-0e27a4e/` and `after/`.
- **Mobile:** 390 × 844 CSS pixels, directories `before-mobile-0e27a4e/` and `after-mobile/`.
- **Routes:** `/`, `/dashboard`, `/tailor`, `/resumes/master-001`, `/builder?id=master-001`, `/resumes/master-001/cover-letter`, `/tracker`, `/settings`, `/resume-wizard`.

The capture harness intercepts every `/api/v1/*` request. Names, companies, contact details, provider state and application cards are synthetic. The final capture pass reported no browser page errors and no page-level horizontal overflow at either viewport.
