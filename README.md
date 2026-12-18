# Arcane Express

*Don't leave the tavern without it!*

This optional rule lets a spellcaster pay for consumed materials out of their purse and reserve coins for reusable components. Built for Foundry VTT 13.351, D&D 5e 5.2.5 and Midi-QOL 13.0.74.

## Open an account

Arcane Express recommends **Item Delete Check** for confirmation before deleting sheet items. It is optional. If you plan to replace a spell, check its savings first. Arcane Express shows payment notifications without keeping a transaction history.

Enable Midi-QOL, its dependencies, and Arcane Express in the world. Leave Midi workflow automation enabled. In **Configure Settings → Arcane Express**, choose **Ask the caster** (default), **Automatic debit**, **Request GM approval**, or **Suspend service**. NPCs are exempt unless enabled. Each user can turn payment notifications off.

- **Revivify** costs 300 gp per cast. Approval reserves no funds. D&D 5e posts the charge with the spell’s resource consumption. Canceling before that step costs nothing. A missed attack or failed outcome after casting does not refund the charge. The system's resource refund includes the coin changes.
- **Chromatic Orb** requires its own 50 gp deposit. Open the credit-card button on the actor sheet, choose **Deposit 50 gp**, then cast as often as needed. Trying to cast without coverage opens the account and stops that cast. The deposit stays out of the purse until withdrawn. It cannot cover a second spell.
- **Withdraw** returns the available portion of a spell’s deposit. Each entry follows its owned item ID. If you replace or delete a spell, resolve its commitments, withdraw the old deposit and fund the new copy. Withdraw balances before uninstalling the module.

GM authorization uses Foundry’s Query User permission and an active GM. A GM casting directly gets the prompt locally. A denial, closed prompt, unavailable GM, or expired request stops the cast. If the GM leaves a player’s request unanswered for 60 seconds, the prompt closes and the player sees “GM approval timed out. No coins or spell slots were spent.” Deposits and withdrawals are separate owner actions.

## Optional services

Equipment upkeep, transfers and casting minimums start disabled. A GM can enable them separately in **Configure Settings → Arcane Express**. Casting rates are in whole copper pieces. A rate of 100 equals 1 gp.

### Equipment assessment

Check **Enable Equipment Upkeep** and save the world settings to show the assessment controls. Turning it off closes equipment windows and hides outstanding invoices for everyone. Re-enabling it restores saved rates and unpaid invoices. Spell costs and savings work either way.

After an adventure, open **Configure Settings → Arcane Express → Assess equipment** or use **Assess equipment** in a character’s account. The GM can also call `game.modules.get("arcane-express").api.assessEquipment()`.

1. Use the pencil beside the date to name the event. **Choose adventurers** lists world characters. The initial selection includes assigned player characters, primary party characters and the character whose account opened the assessment.
2. Review weapons and equipment, including carried gear. Each inventory entry starts at **None** and counts once regardless of stack size. Natural and unarmed entries are excluded. Select **Low**, **Medium** or **Heavy**, or use **Set all** for the selected character.
3. **Rate card** sets world prices in gp. Missing rarity uses Common. For artifacts and unknown rarities, enter a price with the pencil after selecting usage. Selecting usage again resets an individual price adjustment.
4. **Preview statement** shows the selected character’s bill. **Review statements** lists everyone with a positive total. **Issue statements** saves a separate invoice on each character and opens it for online owners. Issuing a statement does not spend coins or change item stats.

| Rarity | Low | Medium | Heavy |
| --- | ---: | ---: | ---: |
| Common | 1 gp | 2.5 gp | 5 gp |
| Uncommon | 2 gp | 5 gp | 10 gp |
| Rare | 4 gp | 10 gp | 20 gp |
| Very rare | 8 gp | 20 gp | 40 gp |
| Legendary | 16 gp | 40 gp | 80 gp |

**Later** and closing the statement leave it in **Outstanding invoices** on both account tabs. Each invoice keeps its original amounts, usage and equipment names through reloads, gear edits and price changes. Paying requires enough coins in the character’s purse. Confirmation deducts the amount and clears the selected invoice in one actor update. Spell savings stay separate. Unpaid invoices live in `flags.arcane-express.invoices`. Arcane Express keeps no paid invoice history.

### Send money

Enable **Player transfers**. Open an owned world character’s account, choose **Send money**, select a recipient and enter an amount in gp. Review the recipient, last four card digits and remaining balance before sending. One copper piece is 0.01 gp. The payment uses only the sender’s purse. The recipient may be offline.

Assigned player characters appear first, followed by the primary party if configured, then other player-owned characters and NPCs under **Minions**. You can pay your own other characters. The sender, GM-only creatures and other groups are excluded.

An active GM and Query User permission are required. The GM client verifies the sender’s ownership and asks their client to confirm the exact pending request automatically. The sender and recipient are updated together. If another module blocks just one side, Arcane Express attempts to restore the other purse. Check both balances before retrying a timed-out or unconfirmed payment. Avoid concurrent purse edits on different clients.

### Casting minimums

Set **Leveled spells · minimum per cast (cp)** and **Cantrips · minimum per cast (cp)** independently. Zero disables that rate. The minimum applies once per direct spell cast, including spells without materials. Consumed components count toward the minimum after quantity is calculated. A reusable deposit stays in savings. With a 100 cp minimum, Magic Missile costs 1 gp, Revivify costs 300 gp, and Chromatic Orb costs 1 gp per cast while its 50 gp deposit remains held.

Explicit 0 gp waivers, scrolls, item casts, Recall Object and free reassertion remain exempt. The usual approval settings apply. **Ignore component prices below (cp)** filters material prices independently.

## Your Arcane Express card

Savings and payment dialogs show the same emerald card with the character’s name and a fictional 16-digit number. The number follows the world actor’s ID through renames, reloads and token changes. A copy or a new import with a different actor ID receives its own number. Coins and deposits still belong to the actor casting the spell.

The first four digits are always `0020`. The remaining digits come from the actor ID. If two IDs generate the same number in a world, the active GM’s client saves an alternate number on the later actor under `flags.arcane-express.card`. The embossed “Member Since 1492 DR” is decorative.

## Underwriting Department

On the first world load the active GM can choose the compendiums players use for spells. **Remind me later** leaves setup pending. **Skip setup** dismisses it for this world. Return through **Configure Settings → Arcane Express → Review spell costs**. The scanner reads pack indexes and saves decisions in world settings. It never edits a compendium or a character.

The picker recognizes the configured D&D Beyond Importer spell compendium, the system’s two SRD spell packs, the official Player’s Handbook spell pack and recognized premium D&D 5e spell packs. Automation compendiums from Chris’s Premades, MMM, Gambit’s Premades, Midi-QOL and Midi Item Showcase Community are excluded, even if selected in the importer.

- **Pricing reviews** shows questionable amounts. Compare the material description, imported field and recommendation. Change either the payment type or amounts before saving. Each accepted ruling takes effect immediately. **Decide later** leaves the spell pending.
- **Spells checked** lets the GM search for any spell in the audit and create a ruling. **Saved rulings** lets the GM modify or remove decisions. Selecting different sources for a scan preserves previous rulings. Select the original source again to manage its decisions.
- **Advisories** identifies unrelated spells sharing an identifier, disabled materials with prices, missing details and special circumstances. No identifier edits are necessary. A disabled Material property always exempts the spell.
- **Check for new pricing issues** is enabled by default. The active GM checks selected packs at startup and after compendium updates. Changes are grouped into a single notice after activity settles. DDB Importer’s spell completion event shortens the delay. Reopen the audit to review issues or disable the setting for manual checks.

**Charge and deposit** enforces both parts independently. For example, Legend Lore requires 200 gp held for its strips and spends 250 gp on incense each cast. The deposit is checked before payment authorization and again at consumption. **Variable charge** and **Variable deposit** prompt for a positive whole quantity. Confirm the actual quantity, including the caster if applicable. **Two deposit rates** allows a route choice for Deep Roots of the Moon. Use **Set coverage** in savings to fund the difference for a chosen quantity. Decreasing the quantity leaves surplus funds on deposit until withdrawal.

## Savings rules

**Savings withdrawals** defaults to owner control. The GM can require withdrawal approval across the world or set a different policy in a spell’s ruling. Requests expire after 60 seconds. Deposits are always owner actions.

| Underwriting option | What happens after a successful cast |
|---|---|
| Reuse the deposit | The same savings cover future casts. Available funds can be withdrawn. |
| Lock until GM review | The deposit stays committed to one ongoing casting. The GM must resolve it before another cast. |
| Commit per casting | Each concurrent cast locks its own deposit. Fund the next casting separately. |
| Named sapphires | Each casting asks which object to bind. The 2024 SRD **Recall Object** activity prompts for the sapphire to crush. If the imported spell lacks this activity, use **Crush sapphire** in **Spell savings** instead. This spends only the selected deposit. Object movement is handled separately. |

All entries remain in the character’s total savings while committed. **Release** returns funds to available savings. **Consume** permanently spends the commitment. Neither operation credits the purse. Ending an effect never automatically spends coins.

When an actor effect is disabled or deleted, the active GM gets a prompt if its originating spell or activity matches a commitment made in the two minutes before effect creation. This is a best-effort match. Check the object and casting time before confirming. If no matching effect exists, no GM was present or the association is uncertain, the GM can open **Spell savings → Review** for the individual commitment. Closing the prompt leaves funds locked.

## Special casting choices

Accept the relevant recommendation in Underwriting to enable these choices for that source spell.

- **Forbiddance** keeps its deposit for a standard cast. Choose **Complete permanent ritual** for the last casting. The existing deposit is spent once at consumption, using the normal payment authorization setting. The GM and player track the 30 days and location.
- **Greater Animate Dead** prompts for new creatures or free reassertion of control. For new animation, confirm total CR. **Astral Projection** suggests selected travelers plus the caster, counting the caster once. The caster can edit the quantity before the payment approval step.
- **Magic Jar** and **Secret Chest** suggest a single locked deposit. **Clone** and **Warding Bond** suggest separate commitments for concurrent casts. **Instant Summons** suggests named sapphires.
- **Ignore component prices below (cp)** defaults to 1 cp. **Exempt required equipment** defaults on for ordinary equipment requirements. Specialized priced objects, such as a miniature sword, still count. These settings affect automatic prices. Explicit GM prices take precedence when Material is enabled.

## Spellbook and pricing desk

Use the emerald credit-card button beside the spell filters in the core Spells tab or Tidy 5e’s Spellbook tab. It opens **Spell costs** for that actor. The original sheet header button opens **Spell savings**. Switch views inside the account window. Each user can hide the spellbook button in Arcane Express settings and reopen the sheet.

The spellbook button supports the core sheet and Tidy 5e 12.5.5 (Classic and Quadrone) with or without Carolingian UI 4.6.10. Hover over the button or focus it with the keyboard to see a gold outline.

**Spell costs** lists directly owned spells with charges, deposits, waived costs or a price that needs review. Expand a row to see the material description and spell identifier. The GM can select **Set override** there or go to **Configure Settings → Arcane Express → Manage spell costs**.

1. Select **+ Add override** and match a spell identifier such as `chromatic-orb` or its full name such as `Chromatic Orb`. Matching ignores case, extra spaces and apostrophe style.
2. Enter the total in gp with up to two decimal places. A zero waives the cost. Choose the spell’s **Consumed** setting, **Charge per cast**, or **Reusable deposit**.
3. Select **Save overrides** to apply the changes across the world. Cancel discards edits. Remove an entry and save to restore the next applicable price. Previously deposited funds remain withdrawable.

## Pricing and scope

Only direct spells with the effective **Material** property qualify for material prices. Removing Material by edit or enchantment exempts the spell from material charges even with a saved price. The optional casting minimum still applies. Existing commitments remain available for GM review. Native item-linked Cast activities, scrolls, riders and triggered sub-activities are exempt. A secondary slot-disabled activity alongside a slot-consuming activity does not start a new charge. A direct slot-free spell can still require materials.

An underwriting ruling has priority for its exact source and material details. For copies without source links, Arcane Express checks an unambiguous DDB definition or matching spell name and identifier with the same material details and rules edition. Changed materials require a fresh review. Next come identifier overrides and then name overrides. Identifiers shared by unrelated names in the latest audit are skipped for identifier overrides. Legacy editions with the same name can share an identifier. Use source rulings for different prices.

When Cost is blank or zero, the module looks for a single fixed price in the materials text. It accepts standard coin abbreviations and English coin names, including `50+ GP`, `1,000 gold pieces` and `2 copper pieces`. Unpriced materials remain free. The breakdown shows the source of each price. This lookup does not search the spell’s full description.

For multiple amounts, variable costs or conflicting prices, the module stops the cast until the GM sets a price. Legacy Revivify with a 100 gp field and 300 gp material text uses 300 gp. A recommendation is never applied automatically. Disable separate material-consuming macros or activity expenses for the same component.

Arcane Express uses the actor’s five standard coin denominations, makes change, and ignores coins in containers. Transfers and payments are guarded against overlapping writes on one client. Avoid editing the same purse simultaneously from multiple clients.

## Project layout

| Path | Purpose |
| --- | --- |
| `module.json` | Foundry package and dependencies |
| `scripts/main.mjs` | World settings, Midi authorization, GM query and D&D 5e consumption |
| `scripts/banking.mjs` | Change, deposits and withdrawals |
| `scripts/transfers.mjs` | Player transfers and GM verification |
| `scripts/equipment.mjs` | GM assessment, rate card, player statements and account controls |
| `scripts/invoices.mjs` | Equipment pricing, outstanding invoices and payment |
| `styles/equipment.css` | Assessment and statement styling |
| `scripts/commitments.mjs` | Withdrawal approvals and active effect reviews |
| `scripts/pricing.mjs` | Material prices, match priority and validation |
| `scripts/overrides.mjs` | GM settings menu and editable world prices |
| `scripts/audit.mjs` | Eligible sources, spell index checks and recommendations |
| `scripts/underwriting.mjs` | GM onboarding, audit dashboard and world rulings |
| `styles/underwriting.css` | Underwriting and quantity dialogs |
| `scripts/card-number.mjs` | Stable actor numbers and collision handling |
| `scripts/card.mjs` | Card artwork and personalized lettering |
| `scripts/teller.mjs` | Account window, payment dialogs, standard and Tidy sheet controls |
| `styles/arcane-express.css` | Card and account styling |
| `tests/` | Portable pricing, banking and card tests |
| `tools/build.py` | ZIP packaging and optional V13 test installation |

Run `node --test` and `python tools/build.py` from the repository. The ZIP in `dist/` contains just the manifest, scripts and styles. In the V13 workspace, `python tools/build.py --install-test` also copies those files into the sibling Foundry Test installation. Requires Python 3.12 for the test installation.

An actor owner can also open savings with `game.modules.get("arcane-express").api.openAccount(actor)`. Deposits are stored as integer copper amounts under `flags.arcane-express.deposits` on the actor.
