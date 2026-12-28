import * as Menu from "@radix-ui/react-dropdown-menu";
import { type BoardCard, type QuestStatus, STATUS_LABELS } from "../../shared/api/types";
import { FROM_BOARD, type MoveTo } from "./moveTargets";
import { Rune } from "../../shared/ui/Rune";
import { RUNES } from "../../shared/ui/runes";
import menuStyles from "../../app/TopBar.module.css";
import styles from "./board.module.css";


/**
 * "Move to…": every move possible without dragging (FR-BOARD-04, design board States sheet),
 * including into and out of the backlog (FR-BACKLOG-02–04). Where the columns aren't in view, `bottomOnly`
 * offers each one once instead of its top and bottom (FR-TODAY-03).
 */
export function MoveMenu({ card, onMoveTo, destinations = FROM_BOARD, bottomOnly = false }: {
  card: BoardCard;
  onMoveTo: MoveTo;
  destinations?: QuestStatus[];
  bottomOnly?: boolean;
}) {
  const positions = bottomOnly ? (["bottom"] as const) : (["top", "bottom"] as const);
  return (
    <Menu.Root>
      <Menu.Trigger
        className={styles.cardMenuButton}
        aria-label={`Move ${card.key} to…`}
        // Keep the card from starting a drag or opening when the menu button is used.
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <svg width="16" height="4" viewBox="0 0 16 4" fill="currentColor" aria-hidden="true">
          <rect x="0" y="0" width="3" height="3" transform="rotate(45 1.5 1.5)" />
          <rect x="6.5" y="0" width="3" height="3" transform="rotate(45 8 1.5)" />
          <rect x="13" y="0" width="3" height="3" transform="rotate(45 14.5 1.5)" />
        </svg>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className={menuStyles.menu} align="end" sideOffset={4} onClick={(e) => e.stopPropagation()}>
          <Menu.Label className={menuStyles.menuLabel}>Move {card.key} to</Menu.Label>
          {destinations.map((status) => (
            <div key={status}>
              {positions.map((position) => (
                <Menu.Item key={position} className={menuStyles.menuItem} onSelect={() => onMoveTo(card, status, position)}>
                  <Rune glyph={RUNES[status]} color={status === "verdandi" ? "var(--color-frost)" : "var(--color-silver)"} />
                  {STATUS_LABELS[status].name} · {bottomOnly ? STATUS_LABELS[status].plain : position}
                </Menu.Item>
              ))}
            </div>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
