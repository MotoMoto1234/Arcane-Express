# Arcane Express

*Don't leave the tavern without it!*

This optional rule lets a spellcaster pay for consumed materials out of their purse and reserve coins for reusable components. Built for Foundry VTT 13.351, D&D 5e 5.2.5 and Midi-QOL 13.0.74.

## Open an account

Enable Midi-QOL, its dependencies, and Arcane Express in the world. Leave Midi workflow automation enabled. In **Configure Settings → Arcane Express**, choose **Ask the caster** (default), **Automatic debit**, **Request GM approval**, or **Suspend service**. NPCs are exempt unless enabled. Each user can turn payment notifications off.

- **Revivify** costs 300 gp per cast. Approval reserves no funds. D&D 5e posts the charge with the spell’s resource consumption. Canceling before that step costs nothing. A missed attack or failed outcome after casting does not refund the charge. The system's resource refund includes the coin changes.
- **Chromatic Orb** requires its own 50 gp deposit. Open the credit-card button on the actor sheet, choose **Deposit 50 gp**, then cast as often as needed. Trying to cast without coverage opens the account and stops that cast. The deposit stays out of the purse until withdrawn. It cannot cover a second spell.
- **Withdraw** returns a spell’s full deposit. Each entry follows the spell’s item ID. If you replace or delete a spell, withdraw the old deposit and fund the new copy. Withdraw balances before uninstalling the module.

GM authorization uses Foundry’s Query User permission and an active GM. A GM casting directly gets the prompt locally. A denial, closed prompt, unavailable GM, or expired request stops the cast. If the GM leaves a player’s request unanswered for 60 seconds, the prompt closes and the player sees “GM approval timed out. No coins or spell slots were spent.” Deposits and withdrawals are separate owner actions.

## Your Arcane Express card

Savings and payment dialogs show the same emerald card with the character’s name and a fictional 16-digit number. The number follows the world actor’s ID through renames, reloads and token changes. A copy or a new import with a different actor ID receives its own number. Coins and deposits still belong to the actor casting the spell.

The first four digits are always `0020`. The remaining digits come from the actor ID. If two IDs generate the same number in a world, the active GM’s client saves an alternate number on the later actor under `flags.arcane-express.card`. The embossed “Member Since 1492 DR” is decorative.

## Spellbook and pricing desk

Use the emerald credit-card button beside the spell filters in the core Spells tab or Tidy 5e’s Spellbook tab. It opens **Spell costs** for that actor. The original sheet header button opens **Spell savings**. Switch views inside the account window. Each user can hide the spellbook button in Arcane Express settings and reopen the sheet.

The spellbook button supports the core sheet and Tidy 5e 12.5.5 (Classic and Quadrone) with or without Carolingian UI 4.6.10. Hover over the button or focus it with the keyboard to see a gold outline.

**Spell costs** lists directly owned spells with charges, deposits, waived costs or a price that needs review. Expand a row to see the material description and spell identifier. The GM can select **Set override** there or go to **Configure Settings → Arcane Express → Manage spell costs**.

1. Select **+ Add override** and match a spell identifier such as `chromatic-orb` or its full name such as `Chromatic Orb`. Matching ignores case, extra spaces and apostrophe style.
2. Enter the total in gp with up to two decimal places. A zero waives the cost. Choose the spell’s **Consumed** setting, **Charge per cast**, or **Reusable deposit**.
3. Select **Save overrides** to apply the changes across the world. Cancel discards edits. Remove an entry and save to restore the next applicable price. Previously deposited funds remain withdrawable.

## Pricing and scope

An identifier override takes priority over a name override. Either can explicitly price a spell that has incomplete component data. Otherwise, the spell must have the Material property. The module uses **Cost** in gp and **Consumed** in the spell details. Legacy Revivify with a 100 gp field and 300 gp text uses 300 gp.

When Cost is blank or zero, the module looks for a single fixed price in the materials text. It accepts standard coin abbreviations and English coin names, including `50+ GP`, `1,000 gold pieces` and `2 copper pieces`. Unpriced materials remain free. The breakdown shows the source of each price. This lookup does not search the spell’s full description.

Each cast uses one fixed amount and one consumption type. For variable or multiple prices without a configured total, the module stops and asks for a total. Set it before casting. For a spell with both reusable and consumed costs, configure the part to automate and handle the other part manually. Disable separate material-consuming macros or activity expenses for the same component.

Applies to direct owned spell activities. Linked casts from other items, scrolls, riders and secondary activities with slot consumption disabled alongside a slot-consuming activity are excluded. Arcane Express uses the actor’s five standard coin denominations, makes change, and ignores coins in containers. Transfers and payments are guarded against overlapping writes on one client. Avoid editing the same purse simultaneously from multiple clients.

## Project layout

| Path | Purpose |
| --- | --- |
| `module.json` | Foundry package and dependencies |
| `scripts/main.mjs` | World settings, Midi authorization, GM query and D&D 5e consumption |
| `scripts/banking.mjs` | Change, deposits and withdrawals |
| `scripts/pricing.mjs` | Material prices, match priority and validation |
| `scripts/overrides.mjs` | GM settings menu and editable world prices |
| `scripts/card-number.mjs` | Stable actor numbers and collision handling |
| `scripts/card.mjs` | Card artwork and personalized lettering |
| `scripts/teller.mjs` | Account window, payment dialogs, standard and Tidy sheet controls |
| `styles/arcane-express.css` | Card and account styling |
| `tests/` | Portable pricing, banking and card tests |
| `tools/build.py` | ZIP packaging and optional V13 test installation |

Run `node --test` and `python tools/build.py` from the repository. The ZIP in `dist/` contains just the manifest, scripts and styles. In the V13 workspace, `python tools/build.py --install-test` also copies those files into the sibling Foundry Test installation. Requires Python 3.12 for the test installation.

An actor owner can also open savings with `game.modules.get("arcane-express").api.openAccount(actor)`. Deposits are stored as integer copper amounts under `flags.arcane-express.deposits` on the actor.
