# Arcane Express

[![Foundry VTT 13.351](https://img.shields.io/badge/Foundry%20VTT-13.351-287D3C?style=for-the-badge&logo=foundryvirtualtabletop&logoColor=white)](#compatibility)
[![D&D 5e 5.2.5](https://img.shields.io/badge/D%26D%205e-5.2.5-A12635?style=for-the-badge&logo=dungeonsanddragons&logoColor=white)](#compatibility)

[![Buy me a coffee on Ko-fi](https://img.shields.io/badge/Buy%20me%20a%20coffee-FF5E5B?style=for-the-badge&logo=kofi&logoColor=white)](https://ko-fi.com/motomoto0295)

[Install Arcane Express](#installation) · [0.6.1 prerelease notes](https://github.com/MotoMoto1234/Arcane-Express/releases/tag/v0.6.1) · [V13 wiki](https://github.com/MotoMoto1234/Arcane-Express/wiki) · [Player guide](https://github.com/MotoMoto1234/Arcane-Express/wiki/Player-Guide) · [GM guide](https://github.com/MotoMoto1234/Arcane-Express/wiki/GM-Guide) · [Report an issue](https://github.com/MotoMoto1234/Arcane-Express/issues)

*Don't leave the tavern without it!*

<p align="center"><img src="docs/arcane-express.svg" alt="The emerald Arcane Express card for a Game Master" width="360"></p>

**Arcane Express** is an optional spell component rule for **Foundry VTT and D&D 5e**. Spend coins directly from your character’s purse for consumed materials. For reusable components, set the money aside once and keep casting while the deposit is funded.

| Spell | What you do | What happens next |
| --- | --- | --- |
| *Revivify* | Approve a 300 gp payment | The cast spends 300 gp when the system consumes resources. |
| *Chromatic Orb* | Deposit 50 gp in spell savings | Cast repeatedly. Withdraw the 50 gp when you no longer need coverage. |
| *Legend Lore* | With the GM’s combined ruling, deposit 200 gp and approve 250 gp | Each cast spends 250 gp. The 200 gp stays in savings. |

> [!IMPORTANT]
> **My release-testing pledge**<br>
> I test every build in my live Foundry games before releasing it. Hotfixes are the only exception. This pledge applies to all of my Foundry modules.

## Compatibility

Tested with **Foundry VTT 13.351**, **D&D 5e 5.2.5** and **Midi-QOL 13.0.74**. This build targets Foundry V13. Midi-QOL and its dependencies are required. Core character sheets and Tidy 5e Classic and Quadrone are supported.

## Installation

The public v0.6.1 prerelease uses the following manifest.

1. Back up your world before testing. In Foundry Setup, go to **Add-on Modules → Install Module**.
2. Paste this version-specific link into **Manifest URL** and choose **Install**.

   ```text
   https://github.com/MotoMoto1234/Arcane-Express/releases/download/v0.6.1/module.json
   ```

3. Launch your world and enable **Arcane Express**, **Midi-QOL** and its dependencies under **Manage Modules**. Keep Midi workflow automation enabled.
4. In **Configure Settings → Arcane Express**, leave **Payment authorization** on **Ask the caster** for your first game. Select the spell compendiums your group uses when the Underwriting Department opens, or choose **Remind me later**.

This manifest stays on v0.6.1. For a different build, use its [release manifest](https://github.com/MotoMoto1234/Arcane-Express/releases). For a manual install, extract [the module ZIP](https://github.com/MotoMoto1234/Arcane-Express/releases/download/v0.6.1/arcane-express-v0.6.1.zip) so the manifest sits at `Data/modules/arcane-express/module.json`.

## At the table

**Players** can open the emerald card beside the spell filters to check **Spell costs**. The sheet header opens **Spell savings**. Each spell has its own deposit. If a cast stops because the deposit is short, fund the difference and cast again.

**GMs** can request approval, allow automatic payments or suspend casting charges. Use **Review spell costs** to check imported spells and save rulings without editing compendiums. Use **Manage spell costs** for world-wide overrides by name or identifier.

**Only want spell components?** Keep the defaults. Equipment upkeep, player transfers and minimum casting fees all start off. In v0.6.1, switching off **Enable Equipment Upkeep** closes equipment windows and hides invoices while preserving outstanding balances.

> [!IMPORTANT]
> Deposits move actual character coins out of the purse. Resolve commitments and withdraw savings before replacing spells or uninstalling. Disable other automation that charges for the same materials.

## Learn more

| Guide | What it covers |
| --- | --- |
| [Getting started](https://github.com/MotoMoto1234/Arcane-Express/wiki/Getting-Started) | Dependencies, setup and a two-spell test |
| [Player guide](https://github.com/MotoMoto1234/Arcane-Express/wiki/Player-Guide) | Deposits, approvals, refunds and the character card |
| [GM guide](https://github.com/MotoMoto1234/Arcane-Express/wiki/GM-Guide) | Pricing rules, compendium audits and overrides |
| [Special spell rules](https://github.com/MotoMoto1234/Arcane-Express/wiki/Special-Spell-Rules) | Combined prices, variable quantities and committed deposits |
| [Optional services](https://github.com/MotoMoto1234/Arcane-Express/wiki/Optional-Services) | Equipment invoices, player transfers and casting minimums |
| [Troubleshooting](https://github.com/MotoMoto1234/Arcane-Express/wiki/Troubleshooting) | Missing controls, blocked casts and recovering savings |

## Feedback and development

[Report a problem](https://github.com/MotoMoto1234/Arcane-Express/issues/new) with your module, Foundry, D&D 5e and Midi-QOL versions, the spell source and edition, the expected cost and the result you saw. Please omit private campaign details.

Run `node --test` from the repository root to run the automated tests. Run `python tools/build.py` to create and verify a ZIP in `dist/` containing the manifest, license, scripts and styles.

[MIT license](LICENSE) · Created by MotoMoto1234
