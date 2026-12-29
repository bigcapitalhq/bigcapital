import type { Item } from '../../Items/models/Item';
import type { ChannelProduct } from '../ChannelConnector';

type Match = Pick<Item, 'id' | 'code' | 'name'>;

/** Index full names and codes, retaining ambiguous keys so they never create duplicates. */
export class ItemMatches {
  private readonly codes = new Map<string, Match | null>();
  private readonly names = new Map<string, Match | null>();

  /**
   * Include newly created items immediately when matching later lines in this batch.
   */
  add(item: Match) {
    const code = item.code?.trim();
    const name = item.name?.trim().toLowerCase();
    if (code) this.codes.set(code, this.codes.has(code) ? null : item);
    if (name) this.names.set(name, this.names.has(name) ? null : item);
  }

  /**
   * Prefer a unique SKU and allow a full-name match only without conflicting codes.
   */
  find({ sku, name }: ChannelProduct) {
    if (sku && this.codes.has(sku)) return this.codes.get(sku);
    const byName = this.names.get(name.toLowerCase());
    if (byName && sku && byName.code?.trim() && byName.code.trim() !== sku)
      return undefined;
    return byName;
  }

  /**
   * Keep distinct SKUs with the same product name separate in Bigcapital's unique names.
   */
  newName({ name, sku }: ChannelProduct) {
    if (!this.names.has(name.toLowerCase())) return name;
    const qualified = name + ' (' + sku + ')';
    if (qualified.length <= 255 && !this.names.has(qualified.toLowerCase()))
      return qualified;
  }
}
