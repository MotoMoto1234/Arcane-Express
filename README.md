# Arcane Express

[![Foundry VTT 13.351](https://img.shields.io/badge/Foundry%20VTT-13.351-287D3C?style=for-the-badge&logo=foundryvirtualtabletop&logoColor=white)](#compatibility)
[![D&D 5e 5.2.5](https://img.shields.io/badge/D%26D%205e-5.2.5-A12635?style=for-the-badge&logo=dungeonsanddragons&logoColor=white)](#compatibility)

[![Buy me a coffee on Ko-fi](https://img.shields.io/badge/Buy%20me%20a%20coffee-FF5E5B?style=for-the-badge&logo=kofi&logoColor=white)](https://ko-fi.com/motomoto0295)

[Install Arcane Express](#installation) · [0.6.2 prerelease notes](https://github.com/MotoMoto1234/Arcane-Express/releases/tag/v0.6.2) · [V13 wiki](https://github.com/MotoMoto1234/Arcane-Express/wiki) · [Player guide](https://github.com/MotoMoto1234/Arcane-Express/wiki/Player-Guide) · [GM guide](https://github.com/MotoMoto1234/Arcane-Express/wiki/GM-Guide) · [Report an issue](https://github.com/MotoMoto1234/Arcane-Express/issues)

*Don't leave the tavern without it!*

<p align="center"><img src="docs/arcane-express.svg" alt="The emerald Arcane Express card for a Game Master" width="360"></p>

**Arcane Express** is an optional spell component rule for **Foundry VTT and D&D 5e**. Spend coins directly from your character’s purse for consumed materials. For reusable components, set the money aside once and keep casting while the deposit is funded.

| Spell | What you do | What happens next |
| --- | --- | --- |
| *Revivify* | Approve a 300 gp payment | The cast spends 300 gp when the system consumes resources. |
| *Chromatic Orb* | Deposit 50 gp in spell savings | Cast repeatedly. Withdraw the 50 gp when you no longer need coverage. |
| *Legend Lore* | Deposit 200 gp and approve 250 gp with combined pricing | Each cast spends 250 gp. The 200 gp stays in savings. |

> [!IMPORTANT]
> **My release-testing pledge**<br>
> I test every build in my live Foundry games before releasing it. Hotfixes are the only exception. This pledge applies to all of my Foundry modules.

## Compatibility

Tested with **Foundry VTT 13.351**, **D&D 5e 5.2.5** and **Midi-QOL 13.0.74**. This build targets Foundry V13. Midi-QOL and its dependencies are required. Core character sheets and Tidy 5e Classic and Quadrone are supported.

## Installation

The public v0.6.2 prerelease uses the following manifest.

1. Back up your world before testing. In Foundry Setup, go to **Add-on Modules → Install Module**.
2. Paste this version-specific link into **Manifest URL** and choose **Install**.

   ```text
   https://github.com/MotoMoto1234/Arcane-Express/releases/download/v0.6.2/module.json
   ```

3. Launch your world and enable **Arcane Express**, **Midi-QOL** and its dependencies under **Manage Modules**. Keep Midi workflow automation enabled.
4. In **Configure Settings → Arcane Express**, leave **Payment authorization** on **Ask the caster** for your first game. Select the spell compendiums your group uses when the Underwriting Department opens, or choose **Remind me later**.

This manifest stays on v0.6.2. For a different build, use its [release manifest](https://github.com/MotoMoto1234/Arcane-Express/releases). For a manual install, extract [the module ZIP](https://github.com/MotoMoto1234/Arcane-Express/releases/download/v0.6.2/arcane-express-v0.6.2.zip) so the manifest sits at `Data/modules/arcane-express/module.json`.

## At the table

**Players** can open the emerald card beside the spell filters to check **Spell costs**. The sheet header opens **Spell savings**. Each spell has its own deposit. If a cast stops because the deposit is short, fund the difference and cast again.

**GMs** can request approval, allow automatic payments or suspend casting charges. Use **Review spell costs** to check imported spells and save rulings without editing compendiums. Use **Manage spell costs** for world-wide overrides by name or identifier.

**Only want spell components?** Keep the defaults. Equipment upkeep, player transfers and minimum casting fees all start off. Switching off **Enable Equipment Upkeep** closes equipment windows and hides invoices while preserving outstanding balances.

> [!IMPORTANT]
> Deposits move actual character coins out of the purse. Resolve commitments and withdraw savings before replacing spells or uninstalling. Disable other automation that charges for the same materials.

## Built-in spell prices in 0.6.2

The v0.6.2 prerelease handles these spells before the first compendium scan.

| Spell | Spend per cast | Keep in savings |
| --- | --- | --- |
| Astral Projection | 1,100 gp per traveler, including the caster once | — |
| Clone | 1,000 gp | 2,000 gp per active clone |
| Compel Avarice | — | 1 gp |
| Conjure Ferryman | — | 2 cp |
| Create Magen | 500 gp for quicksilver | 1,500 gp for the reusable rod |
| Create Undead | — | 150 gp per corpse, reusable |
| Deep Roots of the Moon | — | 50 gp per mile within the Shadow Realm or 500 gp per mile across planes |
| Faerie Toast | 100 gp for the wine, once per cast | — |
| Forbiddance | Spend the deposit once on the final ritual cast | 1,000 gp, reusable for ordinary casts |
| Forced Evolution | 250 gp | — |
| Greater Animate Dead | — | 75 gp × total CR for new creatures. Reasserting control is free. |
| Imprisonment | — | 2014 uses 500 gp per target Hit Die, committed per prison. 2024 uses a flat 5,000 gp. |
| Instant Summons | Spend the selected sapphire when crushed | 1,000 gp per named object |
| Legend Lore | 250 gp | 200 gp for four reusable strips |
| Magic Jar | GM confirms the loss of the container when the spell ends | 500 gp locked for one active casting |
| Magnificent Mansion | — | 15 gp, reusable in both editions |
| Sacrament of the Falling Fire | 100 gp per participant | — |
| Secret Chest | — | 5,050 gp for the chest and replica, locked until GM review |
| Siphon Contamination | 5,500 gp for the fluids and geode | — |
| Undead Enthrallment | — | 500 gp per corpse for black onyx |
| Warding Bond | — | 100 gp per active bond for the pair of rings |

For **Greater Animate Dead**, enter the combined CR in decimal form. The smallest increment is 0.125 (⅛). Arcane Express rounds the total deposit up to the nearest copper piece. For **Create Magen**, handle the unpriced doll separately.

**Correspondence**, **Graffiti Trap** and **Identify Curse** use GF. They remain available for GM review with no automatic currency conversion or charge.

The defaults match known editions and material details. Custom variants still go through ordinary price checks. In **Review spell costs → Spells checked**, open a spell to customize its ruling. Saved GM rulings and matching overrides take priority. Removing a ruling restores the next applicable price.

After an audit, **Set override** uses the spell name when several names share one identifier. Known 2014 and 2024 name pairs stay protected without generating an advisory. For other shared identifiers, **Advisories** lists each group once. Search by spell name or identifier and choose **View spells** to review individual entries.

- **Forbiddance** — Track the days and location at the table. Choose **Complete permanent ritual** on day 30 after casting daily at the same location. The payment comes from savings, so the purse is not charged a second time.
- **Instant Summons** — Name the object when casting. Use **Recall Object** on the 2024 SRD spell or **Crush sapphire** in **Spell savings**. Only the selected sapphire is spent, even if the object cannot travel. Resolve the object's movement separately.
- **Magic Jar** — When the spell ends, the container is destroyed. The GM chooses **Spell savings → Review → Consume** to spend the deposit. Closing the review leaves it locked. Use **Release** only if the table rules that the container survived. On the 2014 SRD spell, start with the utility activity. For a later possession save, turn off spell slot consumption in the system dialog.

For 2014 *Imprisonment*, enter the target’s total Hit Dice when setting coverage and casting. Use **Spell savings → Review → Release** to free a commitment when a prison ends or the target resists the spell. Reusing the same component ends its previous prison. The GM handles that outcome.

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
