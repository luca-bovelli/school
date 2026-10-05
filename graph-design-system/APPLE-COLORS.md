# Apple color reference

Source: [Apple HIG Color specifications](https://developer.apple.com/design/human-interface-guidelines/color?changes=_5_2), retrieved 2026-10-04. The published dark values were updated in June 2025. The web app uses named semantic CSS tokens; these reference values are a fixed web palette, not live UIKit dynamic colors.

| Role                              | Default dark | Increased contrast dark |
| --------------------------------- | ------------ | ----------------------- |
| Blue / accent / selection         | #0091FF      | #5CB8FF                 |
| Red / destructive                 | #FF4245      | #FF6165                 |
| Green / success                   | #30D158      | #4AD968                 |
| Purple                            | #DB34F2      | #EA8DFF                 |
| Yellow / warning                  | #FFD600      | #FEDF43                 |
| Gray / secondary text             | #8E8E93      | #AEAEB2                 |
| Gray 2 / muted text and edges     | #636366      | #7C7C80                 |
| Gray 3 / controls                 | #48484A      | #545456                 |
| Gray 4 / lines                    | #3A3A3C      | #444446                 |
| Gray 5 / raised fills             | #2C2C2E      | #363638                 |
| Gray 6 / surfaces and matte nodes | #1C1C1E      | #242426                 |

The canvas remains pure black, and primary labels are white. Groups use a translucent system-gray-6 fill to retain the subtle nested matte hierarchy. Selection and warning washes derive from the named accent/status colors rather than ad hoc hex values. The live graph texture uses the same CSS tokens, including arrowheads, so the shader and DOM agree.

The user reported #999999 at 17% in Apple's [official Figma UI kit](https://developer.apple.com/design/resources/). The material applies that display-space alpha coating after optical transmission, then adds the sharp rim in linear light. This exact recipe has not been independently established as Apple's native Liquid Glass implementation. Apple's [materials guidance](https://developer.apple.com/design/human-interface-guidelines/materials) describes adaptive blur and luminosity, rather than one fixed RGBA recipe.

A plain sRGB overlay C over a backdrop B gives (1-alpha)B + alpha C. #999999/17% maps black to approximately #1A1A1A and white to #EEEEEE before optical losses and lighting. The measured endpoints #202020 and #B4B4B4 instead imply alpha=107/255 (about 42%) and C=32/alpha (approximately #4C4C4C). These are different blends. The current trial uses #4C4C4C at 42%, derived from those measurements; the final optical output includes transmission tint, Fresnel attenuation and sharp lighting as well. Controlled samples in Chromium and WebKit produce #202020 over black and approximately #A7A8A9 over white.

Apple's [material guidance](https://developer.apple.com/design/human-interface-guidelines/materials) describes regular Liquid Glass as adapting background luminosity and blur to protect text legibility. For clear glass over bright content it suggests a separate dark dimming layer at **35% opacity**. That is a documented dimming example, not a fixed native regular-glass RGBA specification. The 42% gray coating here is our measured dark-mode approximation; it is not claimed to be an Apple-published recipe.
