# Interface design system

## Direction

Practical restaurant inventory, calm and warm like a well-kept prep station. Make frequent stock-taking actions obvious, readable, and easy to tap.

## Domain and signature

Use the restaurant's own vocabulary: kitchen, bar, meseros, ingredients, preparados, packages, cleaning, and shifts. The distinctive pattern is organizing inventory work by area and category rather than presenting one undifferentiated catalog.

## Color and surfaces

Use the existing tokens in `src/app/globals.css`: paper `--paper`, off-white `--surface`, inset-control `--control`, ink `--ink`, muted `--muted`, line `--line`, herb green `--brand`/`--brand-dark`, brass `--brass`, and semantic warning/danger colors. Green communicates primary actions and active navigation; brass is a restrained accent.

Keep the paper canvas, raised off-white cards, and darker inset controls. Prefer the existing quiet borders and surface shifts; avoid adding shadows or new accent hues without a need.

## Type and spacing

Use DM Sans for interface text and Barlow Condensed for headings. Labels and supporting text stay compact; headings lead with weight and display type.

Use a 4px spacing base and existing Tailwind scale. Forms use consistent label-above-control layout and generous touch targets.

## Controls

- Prefer native HTML controls when they fit, including `<select>` for finite choices. Preserve keyboard and screen-reader behavior.
- Reuse the product form control pattern: 48px minimum height, 16px horizontal padding, 12px radius, `--control` fill, and `--line` border.
- For a new category, show the name input only after choosing the explicit “Crear categoría nueva…” option.
- Disable controls during loading or saving; preserve visible focus, loading, empty, and error states.
