# Acedra LMS — Design System Specification

## 1. Aesthetic Philosophy

Acedra follows an **enterprise-grade, calm, high-clarity design language** inspired by Linear, Stripe Dashboard, Vercel Dashboard, and Notion:
- Restrained color usage with strict semantic meaning.
- Crisp hierarchy, generous reading measure (`68ch–75ch` in lesson content), and consistent grid rhythm (`4px` base unit).
- Zero emoji in product UI; **Lucide Icons** used uniformly at `16px` (`w-4 h-4`) for controls and `20px` (`w-5 h-5`) for navigation/headers.
- Fast, subtle state transitions (`150ms cubic-bezier(0.16, 1, 0.3, 1)`).

---

## 2. Color Tokens (Centralized CSS Custom Properties)

### Light Theme Defaults
| Token | Hex | Role |
| :--- | :--- | :--- |
| `--acedra-primary` | `#172B4D` | Deep institutional navy (brand anchor, active accents) |
| `--acedra-primary-interactive` | `#315B91` | Primary buttons, links, focus rings |
| `--acedra-primary-hover` | `#264975` | Hover state for primary interactive controls |
| `--acedra-primary-subtle` | `#EDF2F8` | Subtle active pill / selection surface fill |
| `--acedra-primary-foreground` | `#FFFFFF` | Computed dynamically via WCAG AA luminance contrast |
| `--acedra-accent` | `#2563EB` | Secondary highlight / active indicator |
| `--acedra-bg` | `#F7F8FA` | Application canvas background |
| `--acedra-surface` | `#FFFFFF` | Cards, panels, tables, navigation rail |
| `--acedra-surface-subtle` | `#F1F4F8` | Table headers, hover fills, muted badges |
| `--acedra-border` | `#E5E9F0` | Hairline 1px borders |
| `--acedra-text-primary` | `#202938` | Headings & primary copy |
| `--acedra-text-secondary` | `#667085` | Metadata, helper text, secondary labels |
| `--acedra-success` | `#16845B` | Published, passed, completed, healthy |
| `--acedra-warning` | `#B7791F` | Pending, draft, approaching deadline |
| `--acedra-error` / `--acedra-danger` | `#C43D3D` | Validation errors, overdue, destructive actions |
| `--acedra-error-bg` / `--acedra-danger-bg` | `#FEF2F2` | Error / destructive alert surface background |

### Dark Theme (`[data-theme="dark"]`)
- `--acedra-bg`: `#0D1117`
- `--acedra-surface`: `#141A23`
- `--acedra-surface-subtle`: `#1C2431`
- `--acedra-border`: `#263042`
- `--acedra-text-primary`: `#EDF2F7`
- `--acedra-text-secondary`: `#94A3B8`

### Dynamic Institutional Branding Safety
When an administrator updates primary/secondary/accent/background colors in `/admin/branding`, `src/lib/color.ts` computes relative luminance and enforces **WCAG 2.2 AA** contrast (`>= 4.5:1` for text, `>= 3:1` for UI controls), automatically selecting accessible foreground tokens and surfacing real-time contrast warnings in the Branding Studio.

---

## 3. Typography (`Inter`)

Bundled locally via `@fontsource/inter` (weights `400`, `500`, `600`, `700`) so offline/air-gapped self-hosted deployments render identically without external font CDN calls.

| Role | Size / Line-Height | Weight | Tracking |
| :--- | :--- | :--- | :--- |
| Page Title (`h1`) | `22px / 28px` (`1.375rem`) | `600` | `-0.02em` |
| Section Heading (`h2`) | `16px / 24px` (`1rem`) | `600` | `-0.01em` |
| Card / Subheading (`h3`) | `14px / 20px` (`0.875rem`) | `600` | `0` |
| Body | `14px / 21px` (`0.875rem`) | `400` | `0` |
| Lesson Long-Form Prose | `15px / 26px` (`0.9375rem`) | `400` | `0` |
| Label / UI Control | `13px / 18px` (`0.8125rem`) | `500` | `0` |
| Metadata / Caption | `12px / 16px` (`0.75rem`) | `400` | `0.01em` |

---

## 4. Layout Geometry & Responsive Breakpoints

- **Desktop (`>= 1024px`)**: Fixed/collapsible `240px` left sidebar (`64px` collapsed) + `56px` compact top bar + max-width `1320px` fluid content container with `24px` padding.
- **Tablet (`768px–1023px`)**: Slide-over navigation drawer + compact top bar + 2-column adaptive grids.
- **Mobile (`< 768px`)**: Slide-over navigation drawer + bottom/sticky contextual bar in learning player + single-column stacked cards and horizontal-scroll-safe responsive tables.
