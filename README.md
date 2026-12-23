# SkillPath — Technology Learning Platform

SkillPath is an educational project by IVUnionTech covering robotics, electronics and programming.

## Public pages
- Home and skill check: https://twinsync-92.github.io/-skillpath/
- Learning Centre: https://twinsync-92.github.io/-skillpath/learn.html
- Learner dashboard: https://twinsync-92.github.io/-skillpath/dashboard.html
- Plans: https://twinsync-92.github.io/-skillpath/plans.html

## Current feature status
- Public beginner lessons and quizzes are included in the Learning Centre.
- Lesson completion and the skill-check snapshot are stored in browser local storage. They do not currently sync between devices or to a cloud account.
- Google sign-in is provided through Firebase Authentication.
- The dashboard displays local learning progress and the latest local skill-check snapshot.
- Pro and Max are proposed plans. Paid access, recurring billing and live payment activation are not active features.
- The PayHere integration is a separate sandbox implementation and must not be treated as live checkout.

## Deployment
The repository includes a GitHub Actions workflow at `.github/workflows/deploy-pages.yml` that validates the main site files and deploys the repository root to GitHub Pages on pushes to `main`. In GitHub repository settings, Pages must use **GitHub Actions** as its build and deployment source.

## Development notes
- Static site pages are in the repository root.
- Firebase web-app configuration is public configuration; never place service-account private keys or merchant secrets in client-side files.
- Cloudflare Worker secrets must remain configured as encrypted Worker secrets.
- Firestore rules should deny client access to payment records; payment state must be changed only by trusted server-side code.
- Electrical content is educational and low-voltage focused. Household mains, energized equipment and safety-critical work require qualified personnel, approved procedures and compliance with applicable standards.

## Contact
twinsyncivtechnology92@gmail.com
