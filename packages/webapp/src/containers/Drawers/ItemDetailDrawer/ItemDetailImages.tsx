import intl from 'react-intl-universal';
import { useItemDetailDrawerContext } from './ItemDetailDrawerProvider';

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
        /**
         * Use the file name or a localized image name for each thumbnail.
         */
        (image) => {
          const name =
            image.originName ||
            intl.get('item_image_unnamed', { id: image.id });
          return (
            <img
              key={image.id}
              className="item-drawer__images-thumb"
              src={image.thumbnailUri ?? image.imageUri ?? undefined}
              alt={name}
              title={name}
              loading="lazy"
            />
          );
        },
      )}
    </section>
  );
}
