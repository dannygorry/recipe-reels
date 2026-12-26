---
name: design-polish
description: Final design polish pass before publishing a website or app. Checks 17 small details that make a UI look finished (alignment, neutral colours, button labels, thin text, colour-only warnings, shadows, gradients, overlaps, motion, focus rings, phone overflow, screen height, quote marks, link previews). Use when the user asks to polish, tidy, review or check the design of a page, screen or app, or says it's about to be published or released.
---

# Design polish pass

Go through the UI against the checklist below, fix what fails, and report what changed. Polish only: keep the
existing look, colours, fonts and layout unless an item says otherwise. If the project has a design system
(tokens, theme file, shared components), every fix uses it.

## How to work

1. Find the design system first: theme/tokens files, shared components, global CSS. Note the colours, font
   weights, spacing and radii it defines.
2. List the screens or pages. For each, read the code (and, if you can run it, look at it on a narrow phone
   width, about 360 px, and a desktop width).
3. Check every item below. Skip items that don't apply to the platform (marked **web** or **app**) and say so.
4. Fix the failures with the smallest change. Prefer fixing a shared component or token over patching each use.
5. Report: what you changed, which items already passed, and which you skipped and why.

## The checklist

1. **Fewer alignment lines.** Things on a screen should start on as few left edges as possible. Text, inputs,
   buttons and images inside a card share one inner edge; don't let each element have its own padding. Count
   the distinct left edges and reduce them.

2. **Meta tags and a preview image** (web). Every page has a `<title>`, `meta description`, Open Graph and
   Twitter tags (`og:title`, `og:description`, `og:image` 1200x630, `og:url`, `twitter:card=summary_large_image`)
   and a favicon, so shared links show a proper card. For an app: the store listing and app icon play this role.

3. **Motion at 24 fps or more.** Below that, movement looks choppy. Animate only `transform` and `opacity`
   (web) or use the native driver / Reanimated (React Native). Never animate width, height, top/left, or
   shadows frame by frame. Respect "reduce motion" settings.

4. **All neutrals the same hue.** Mixed greys (a cool grey border next to a warm beige background) are a common
   sign of AI-generated design. Pick one hue (the brand's or the background's) and derive every grey, border
   and muted text colour from it, only changing lightness. Pure `#888`-style greys next to tinted backgrounds fail.

5. **Button labels on one line.** Long labels break on small phones ("Start free / trial"). Make labels short,
   set `white-space: nowrap` / `numberOfLines={1}`, and let buttons stack vertically or go full width on narrow
   screens instead of squeezing text.

6. **Eased gradients.** A straight linear fade (e.g. image to transparent under text) leaves a visible hard line
   where it ends. Use an eased gradient: several colour stops following an ease-in-out curve, or a
   gradient-easing helper.

7. **Slashed or dotted zeros in codes.** Anywhere people read or type codes (access codes, order numbers, keys,
   coupon codes), use a font or setting that tells 0 from O: `font-variant-numeric: slashed-zero`, a monospace
   font with a slashed zero, or leave O out of generated codes.

8. **Fade overlapping things as a group.** Overlapping avatars or chips at reduced opacity show darker patches
   where they overlap. Put the opacity on the container (or render to one layer) instead of on each item.

9. **Highlights stick out; content doesn't move.** An active row, tab or selected item gets its highlight
   (background pill) extending beyond the text, while the text stays exactly where it was. Selecting an item
   must never shift its icon or label sideways. Use negative margin or padding on the highlight, not on the text.

10. **Use the design system.** No one-off colours, font sizes, spacing or radii. Status colours (success, error,
    warning) keep their meaning but use the system's shade, tuned to sit well on its background, not stock
    bright green and red.

11. **Keep the focus ring** (web, and apps with keyboard support). Never `outline: none` without a replacement.
    Use `:focus-visible` with a clear ring in the design system's colour, so keyboard users can see where they are.

12. **Nothing scrolls sideways on phones.** Long words, links and code make the page wiggle. Use
    `overflow-wrap: anywhere` on text, `min-width: 0` on flex/grid children, `max-width: 100%` on media, and
    check at 320-360 px. In apps: long strings wrap or truncate, rows don't overflow the screen.

13. **No thin small text.** Thin and light weights (100-300) vanish at small sizes. Below about 16 px use
    regular (400) or heavier, and keep contrast at least 4.5:1 (WCAG AA).

14. **Urgency in words, not only colour.** Not everyone can see red. A warning, error, overdue or required state
    says it in words and/or an icon ("Past due", "Card declined"), not just a red colour. Primary actions read
    as actions ("Pay now").

15. **Full-screen sections use `svh`** (web). `100vh` jumps when the phone's address bar shows or hides. Use
    `100svh` (or `100dvh` where it should follow the bar), with `100vh` as a fallback. In apps: use safe-area
    insets instead of fixed heights.

16. **Tint shadows on colour.** Grey or black shadows look dirty on a coloured background. Make the shadow a
    darker, more saturated version of the background colour (e.g. `rgba` of a deep orange on orange), with low
    opacity.

17. **Hang the quote marks.** In large quotes and headings that start with a quote mark, the mark sits outside
    the text block so every line of text starts on the same edge (`hanging-punctuation: first` where supported,
    or a negative text-indent / absolutely positioned mark).

## Report format

Short plain-language summary for a non-developer, then a table: item, status (fixed / already fine / not
applicable), and where (file or screen). Mention anything you could not check (for example, you could not view
the app on a real phone).
