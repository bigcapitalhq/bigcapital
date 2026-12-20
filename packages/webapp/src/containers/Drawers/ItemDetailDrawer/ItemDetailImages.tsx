import intl from 'react-intl-universal';
import { useItemDetailDrawerContext } from './ItemDetailDrawerProvider';

const IMAGE_TYPE_LABELS: Record<string, string> = {
  front: 'item_images_front',
  rear: 'item_images_rear',
  other: 'item_images_other',
};

/**
 * Show the item's images as read-only thumbnails in the detail drawer.
 */
export function ItemDetailImages() {
  const { item, itemImagesEnabled } = useItemDetailDrawerContext();
  const images = item?.images ?? [];

  if (!itemImagesEnabled || images.length === 0) {
    return null;
  }

  return (
    <section
      className="item-drawer__images"
      aria-label={intl.get('item_images')}
    >
      {images.map(
        /** Keep the image role available on hover and as a fallback description. */
        (image) => {
          const role = intl.get(IMAGE_TYPE_LABELS[image.type] ?? 'other');
          return (
            <img
              key={image.id}
              className="item-drawer__images-thumb"
              src={image.thumbnailUri ?? image.imageUri ?? undefined}
              alt={image.originName || role}
              title={role}
              loading="lazy"
            />
          );
        },
      )}
    </section>
  );
}
