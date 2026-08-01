---
name: Aetheric Dark
colors:
  surface: '#17111a'
  surface-dim: '#17111a'
  surface-bright: '#3e3741'
  surface-container-lowest: '#120c15'
  surface-container-low: '#1f1923'
  surface-container: '#231d27'
  surface-container-high: '#2e2832'
  surface-container-highest: '#39323d'
  on-surface: '#ebdfec'
  on-surface-variant: '#d1c1d5'
  inverse-surface: '#ebdfec'
  inverse-on-surface: '#352e38'
  outline: '#9a8c9f'
  outline-variant: '#4e4353'
  surface-tint: '#e4b5ff'
  primary: '#e4b5ff'
  on-primary: '#4e0078'
  primary-container: '#c265ff'
  on-primary-container: '#44006a'
  inverse-primary: '#8c25cc'
  secondary: '#e4b5ff'
  on-secondary: '#471a63'
  secondary-container: '#62357e'
  on-secondary-container: '#d8a5f6'
  tertiary: '#f7bc62'
  on-tertiary: '#442b00'
  tertiary-container: '#bb8732'
  on-tertiary-container: '#3b2500'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#f4d9ff'
  primary-fixed-dim: '#e4b5ff'
  on-primary-fixed: '#2f004b'
  on-primary-fixed-variant: '#6f00a9'
  secondary-fixed: '#f4d9ff'
  secondary-fixed-dim: '#e4b5ff'
  on-secondary-fixed: '#2f004b'
  on-secondary-fixed-variant: '#5f337b'
  tertiary-fixed: '#ffddb1'
  tertiary-fixed-dim: '#f7bc62'
  on-tertiary-fixed: '#291800'
  on-tertiary-fixed-variant: '#624000'
  background: '#17111a'
  on-background: '#ebdfec'
  surface-variant: '#39323d'
typography:
  headline-lg:
    fontFamily: Inter
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
  headline-md:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.5px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  base: 8px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  gutter: 16px
  margin: 24px
---

# Design System: Aetheric Dark

## Brand & Style
The brand personality is defined by a sophisticated, ethereal violet "Aetheric" aesthetic, now reimagined for a deep, immersive environment. It targets a tech-forward, creative audience, evoking a sense of clarity, inspiration, and fluid productivity within a focused digital space.

The design style follows a **Modern Corporate** approach with a heavy lean into **Glassmorphism**. By utilizing a dark mode foundation with luminous translucent layers, the UI feels premium and expansive. It balances professional reliability with a vibrant, futuristic edge, using purple primary tones to guide the user's eye through a high-fidelity, low-light digital landscape.

## Colors
The palette is anchored in a **Dark Mode** environment. The primary color is a vibrant **Amethyst Purple (#a846e7)**, which provides a luminous contrast against dark surfaces for key actions. The secondary color is a muted **Deep Lavender (#9364b0)**, providing tonal support and subtle depth.

A tertiary **Ochre (#875a00)** serves as a functional accent for highlights or warnings, offering a warm counterpoint to the cool-toned primary spectrum. The neutral palette is a **Warm Stone Grey (#7d7480)**, used to derive deep background tones and surface containers that maintain a cohesive, sophisticated temperature, ensuring that purple accents remain legible and prominent against the dark backdrop.

## Typography
The system uses **Inter**, a highly legible geometric neo-grotesque typeface designed for screens. This choice enhances the "Modern Tech" feel of the brand.

In this dark environment, headlines utilize heavier weights (600-700) to maintain strong visual presence. Body text remains at a standard weight, with high-contrast rendering to ensure maximum readability against dark backgrounds. The use of Inter across all levels (headlines, body, and labels) creates a unified, streamlined aesthetic that feels efficient and contemporary.

## Layout & Spacing
The system utilizes a **Fluid Grid** model with an 8px base unit. The layout adapts to screen size, using 16px gutters and 24px margins as the standard for desktop.

The rhythm is consistent and mathematical, providing a sense of order in the clean interface. For mobile, margins tighten to 16px to maximize real estate, while maintaining the 8px spacing increments between elements to ensure a rhythmic vertical flow.

## Elevation & Depth
In this dark-themed system, depth is conveyed through **Tonal Layers** and **Glassmorphism**. Surfaces closer to the user are rendered in lighter grey shades or with subtle semi-transparent overlays that "catch" light.

Backdrop blurs are encouraged for overlays and navigation bars to create a sense of physical space and hierarchy. Shadows are used to simulate glow; alternatively, subtle 1px inner borders or "glow" effects using a low-opacity primary purple are used to indicate interactive or elevated states, making components appear to float above the dark base.

## Shapes
The design utilizes a **Rounded** shape language. Standard UI elements (buttons, inputs) feature a 0.5rem (8px) corner radius. Larger containers like cards use 1rem (16px), and high-level containers use 1.5rem (24px). This rounding softens the technical feel of the interface, making the glowing dark aesthetic feel approachable and modern.

## Components
- **Buttons:** Primary buttons use the bold Amethyst Purple (#a846e7) with white text to pop against the dark theme. Secondary buttons use a ghost style with a Lavender border.
- **Cards:** Elevated with a subtle background brightness (surface-container) and 16px rounded corners.
- **Inputs:** Darker-than-background surface with a 1px stone-grey border that glows purple on focus.
- **Chips:** Highly rounded (pill-shaped) with low-opacity fills of the primary or secondary colors.
- **Lists:** Separated by low-contrast dark dividers, utilizing Inter's medium weight for primary list items.