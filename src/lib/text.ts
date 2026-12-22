/** Lower-cased, accent-free form of a name, so a search for "alclad" also finds "Alclad". */
export const searchKey = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');

/** Alternate recipes are named "Alternate: Cast Screw"; the kind is shown separately, so the marker is dropped:
 *  in front in most languages (Chinese with its own colon), behind in French and Ukrainian. */
export const recipeLabel = (label: string, kind: string) =>
  kind === 'alternate' ? label.replace(/^[^:：]+[:：]\s*/, '').replace(/\s*\((alternative|дод\. кресленик)\)$/, '') : label;

/** "Miner Mk.2" -> "Mk.2" where the miner picker already says what it is. */
export const minerLabel = (x: { id: string; name: string }) => {
  const mk = x.id.match(/Mk(\d+)/)?.[1];
  if (!mk) return x.name;
  return x.name.match(/[^\s\d]+\.\s?\d+$/)?.[0] ?? `Mk.${mk}`;
};
