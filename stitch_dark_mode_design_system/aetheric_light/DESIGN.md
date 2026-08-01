---
name: Aetheric Light
colors:
  surface: '#fff7fd'
  surface-dim: '#e2d6e4'
  surface-bright: '#fff7fd'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#fcf0fe'
  surface-container: '#f6eaf8'
  surface-container-high: '#f0e4f2'
  surface-container-highest: '#ebdfec'
  on-surface: '#1f1923'
  on-surface-variant: '#4e4353'
  inverse-surface: '#352e38'
  inverse-on-surface: '#f9edfb'
  outline: '#807384'
  outline-variant: '#d1c1d5'
  surface-tint: '#8c25cc'
  primary: '#8a21c9'
  on-primary: '#ffffff'
  primary-container: '#a543e4'
  on-primary-container: '#fffbff'
  inverse-primary: '#e4b5ff'
  secondary: '#784b95'
  on-secondary: '#ffffff'
  secondary-container: '#e1adff'
  on-secondary-container: '#683b84'
  tertiary: '#7e5300'
  on-tertiary: '#ffffff'
  tertiary-container: '#9b6b16'
  on-tertiary-container: '#fffbff'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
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
  background: '#fff7fd'
  on-background: '#1f1923'
  surface-variant: '#ebdfec'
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

# Design System: Aetheric Light

## Brand & Style
The brand personality is defined by a sophisticated, ethereal violet "Aetheric Light" aesthetic. It targets a tech-forward, creative audience, evoking a sense of clarity, inspiration, and fluid productivity. 

The design style follows a **Modern Corporate** approach with a heavy lean into **Glassmorphism**. By utilizing a light mode foundation with soft translucent layers, the UI feels airy and premium. It balances professional reliability with a vibrant, futuristic edge, using purple primary tones to guide the user's eye through a high-fidelity digital landscape.

## Colors
The palette is anchored in a **Light Mode** environment. The primary color is a vibrant **Amethyst Purple (#a846e7)**, used for key actions and brand presence. The secondary color is a muted **Deep Lavender (#9364b0)**, providing tonal support without competing for attention. 

A tertiary **Ochre (#875a00)** serves as a functional accent for highlights or warnings that require a shift away from the cool-toned primary spectrum. The neutral palette is a **Warm Stone Grey (#7d7480)**, ensuring that backgrounds and surfaces maintain a cohesive, sophisticated temperature that lets the purple accents remain legible and prominent against the light backdrop.

## Typography
The system uses **Inter**, a highly legible geometric neo-grotesque typeface designed for screens. This choice enhances the "Modern Tech" feel of the brand. 

Headlines utilize heavier weights (600-700) to create a strong visual hierarchy against the light background. Body text remains at a standard weight for maximum readability. The use of Inter across all levels (headlines, body, and labels) creates a unified, streamlined aesthetic that feels efficient and contemporary.

## Layout & Spacing
The system utilizes a **Fluid Grid** model with an 8px base unit. The layout adapts to screen size, using 16px gutters and 24px margins as the standard for desktop. 

The rhythm is consistent and mathematical, providing a sense of order in the clean interface. For mobile, margins tighten to 16px to maximize real estate, while maintaining the 8px spacing increments between elements to ensure a rhythmic vertical flow.

## Elevation & Depth
In this light-themed system, depth is conveyed through **Tonal Layers** and **Glassmorphism**. Surfaces closer to the user are rendered in brighter white shades or with subtle semi-transparent overlays.

Backdrop blurs are encouraged for overlays and navigation bars to create a sense of physical space without cluttering the light aesthetic. Shadows are used sparingly and are extra-diffused; alternatively, subtle 1px inner borders or "glow" effects using a low-opacity primary purple are used to indicate interactive or elevated states.

## Shapes
The design utilizes a **Rounded** shape language. Standard UI elements (buttons, inputs) feature a 0.5rem (8px) corner radius. Larger containers like cards use 1rem (16px), and high-level containers use 1.5rem (24px). This rounding softens the technical feel of the interface, making it more approachable and modern.

## Components
- **Buttons:** Primary buttons use the bold Amethyst Purple (#a846e7) with white text. Secondary buttons use a ghost style with a Lavender border.
- **Cards:** Elevated with a subtle background brightness and 16px rounded corners.
- **Inputs:** Slightly off-white surface with a 1px stone-grey border that glows purple on focus.
- **Chips:** Highly rounded (pill-shaped) with low-opacity fills of the primary or secondary colors.
- **Lists:** Separated by low-contrast dividers, utilizing Inter's medium weight for primary list items.