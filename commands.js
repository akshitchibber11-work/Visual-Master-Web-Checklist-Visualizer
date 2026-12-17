export const COMMANDS = [
  {
    id: 'REORDER_CIRCLE',
    triggers: ['reorder circle', 'circle layout', 'make circle', 'circle karo'],
    run: () => {
      window._reorderLayout?.('circle');
    }
  },
  {
    id: 'MARK_DONE',
    pattern: /^(?:mark\s+)?(?:task\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:done|complete|completed|finished)$/i,
    run: (match, helpers) => {
      const idx = helpers.parseWordNumber(match[1]) - 1;
      helpers.setTaskDoneByIndex(idx, true);
    }
  },
  {
    id: 'HIDE_CONTROLS',
    triggers: ['hide controls', 'zen mode', 'clean screen', 'controls band'],
    run: () => {
      window._setHudVisible?.(false);
    }
  },
  {
    id: 'SHOW_CONTROLS',
    triggers: ['show controls', 'open controls', 'controls dikhao'],
    run: () => {
      window._setHudVisible?.(true);
    }
  }
];