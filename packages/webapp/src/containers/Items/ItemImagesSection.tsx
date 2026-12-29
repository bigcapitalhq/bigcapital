import { Intent } from '@blueprintjs/core';
import { ArrowsLeftRightIcon, PlusIcon, XIcon } from '@blueprintjs/icons/next';
import { useFormikContext } from 'formik';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { useDropzone } from 'react-dropzone-esm';
import intl from 'react-intl-universal';
import { Sortable } from 'react-sortablejs';
import styled from 'styled-components';
import { useItemFormContext } from './ItemFormProvider';
import {
  ItemImagePickerDialog,
  imageDropOptions,
} from './ItemImagePickerDialog';
import type { ItemFormValues, ItemImageDraft } from './types';
import type { ItemImage } from '@bigcapital/sdk-ts';
import { AppToaster } from '@/components';
import { useUploadUnlinkedItemImages } from '@/hooks/query/items';

export const ITEM_IMAGES_MAX_COUNT = 15;

interface PickerState {
  replaceId?: number;
  selection: ItemImage[];
  preserveUntouchedName: boolean;
}

/**
 * Keep the active form field focused when opening the picker with the mouse.
 */
function keepFieldFocus(event: MouseEvent<HTMLButtonElement>) {
  event.preventDefault();
}

/**
 * Drop a single image or open the picker to replace a thumbnail in place.
 */
function ReplaceImage({
  label,
  onOpen,
}: {
  label: string;
  onOpen: (files?: File[]) => void;
}) {
  /**
   * Open the library for replacement without uploading a file.
   */
  function openPicker() {
    onOpen();
  }

  const { getRootProps, isDragActive } = useDropzone({
    ...imageDropOptions,
    multiple: false,
    onDropAccepted: onOpen,
  });

  return (
    <ReplacementTarget {...getRootProps()} data-dragging={isDragActive}>
      <ActionButton
        type="button"
        title={label}
        aria-label={label}
        onClick={openPicker}
      >
        <ArrowsLeftRightIcon size={14} />
      </ActionButton>
    </ReplacementTarget>
  );
}

/**
 * Display a row of thumbnails above the basic details heading inside the card.
 */
export function ItemImagesSection() {
  const { item, isNewMode } = useItemFormContext();
  const { values, touched, setFieldValue, setFieldTouched, isSubmitting } =
    useFormikContext<ItemFormValues>();
  const { imageDraft, removedImageIds } = values;
  const saved = isNewMode ? [] : (item?.images ?? []);
  const thumbnails: ItemImageDraft[] = imageDraft ?? saved;
  const remaining = ITEM_IMAGES_MAX_COUNT - thumbnails.length;
  const [picker, setPicker] = useState<PickerState | null>(null);
  const upload = useUploadUnlinkedItemImages();
  const rowRef = useRef<HTMLElement>(null);
  const sortable = thumbnails.length > 1 && !isSubmitting;

  /**
   * Move a saved or pending image to change its position in the items gallery.
   */
  const moveImage = useCallback(
    /**
     * Insert the moved thumbnail at the requested position in the form draft.
     */
    (from: number, to: number) => {
      if (from === to || to < 0 || to >= thumbnails.length) return;
      const next = [...thumbnails];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      setFieldValue('imageDraft', next, false);
    },
    [thumbnails, setFieldValue],
  );

  useEffect(
    /**
     * Keep local sorting separate from the dropzones that accept external files.
     */
    () => {
      const row = rowRef.current;
      if (!row || !sortable) return;
      const sorter = Sortable.create(row, {
        draggable: '[data-image-id]',
        filter: 'button, input',
        preventOnFilter: false,
        forceFallback: true,
        fallbackOnBody: true,
        fallbackTolerance: 4,
        delayOnTouchOnly: true,
        delay: 150,
        animation: 150,
        /**
         * Restore the DOM before React reconciles the new order by image ID.
         */
        onEnd({ item, oldDraggableIndex: from, newDraggableIndex: to }) {
          if (from == null || to == null) return;
          item.remove();
          row.insertBefore(item, row.children[from] ?? null);
          moveImage(from, to);
        },
      });
      /**
       * Detach pointer listeners when the gallery changes or unmounts.
       */
      return () => sorter.destroy();
    },
    [sortable, moveImage],
  );

  /**
   * Stage dropped or chosen files and preselect the newly uploaded pictures.
   */
  function uploadImages(files: File[], state = picker) {
    if (!state || upload.isPending) return;
    const single = state.replaceId != null || remaining === 1;
    const slots = single ? 1 : remaining - state.selection.length;
    if (files.length > slots) {
      AppToaster.show({
        message: intl.get('item_image_limit_reached'),
        intent: Intent.WARNING,
      });
    }
    if (slots <= 0) return;
    upload.mutate(files.slice(0, slots), {
      /**
       * Keep the existing selection unless replacing a single thumbnail.
       */
      onSuccess(images) {
        setPicker({
          ...state,
          selection: single ? images : [...state.selection, ...images],
        });
      },
      /**
       * Keep the library open so a failed upload can be retried.
       */
      onError() {
        AppToaster.show({
          message: intl.get('item_images_upload_failed'),
          intent: Intent.DANGER,
        });
      },
    });
  }

  /**
   * Open the library to add images or replace a specific thumbnail.
   */
  function openPicker(replaceId?: number, files?: File[]) {
    const state = {
      replaceId,
      selection: [],
      preserveUntouchedName: isNewMode && !values.name && !touched.name,
    };
    setPicker(state);
    if (files) uploadImages(files, state);
  }

  /**
   * Discard the dialog selection while retaining uploaded pictures in the library.
   */
  function closePicker() {
    // Opening the dialog blurs the automatically focused name before the user types.
    if (picker?.preserveUntouchedName) setFieldTouched('name', false, false);
    setPicker(null);
  }

  /**
   * Change only the tentative selection until the user confirms.
   */
  function selectImages(selection: ItemImage[]) {
    if (picker) setPicker({ ...picker, selection });
  }

  /**
   * Append images in selection order or keep the position of a replaced photo.
   */
  function confirmImages() {
    if (!picker) return;
    const { replaceId, selection } = picker;
    const next = [...thumbnails];
    if (replaceId != null) {
      const index = next.findIndex(
        /**
         * Replace the photo in its current position, including after a drag.
         */
        (image) => image.id === replaceId,
      );
      if (index < 0) return closePicker();
      const replaces =
        next[index].replaces ??
        saved.find(
          /**
           * Keep the original saved photo through repeated replacements.
           */
          (image) => image.id === replaceId,
        );
      next[index] = { ...selection[0], replaces };
    } else {
      next.push(...selection);
    }
    setFieldValue('imageDraft', next, false);
    closePicker();
  }

  /**
   * Open the library to select additional item images.
   */
  function addImages() {
    openPicker();
  }

  const { getRootProps, isDragAccept, isDragReject } = useDropzone({
    ...imageDropOptions,
    /**
     * Let a drop onto the plus tile start an upload in the same picker.
     */
    onDropAccepted: (files) => openPicker(undefined, files),
    disabled: remaining <= 0,
  });

  /**
   * Render image controls over the thumbnail on hover and keyboard focus.
   */
  function renderThumbnail(image: ItemImageDraft, index: number) {
    const { id, originName, replaces } = image;
    const name = originName || intl.get('item_image_unnamed', { id });
    const removeLabel = intl.get('item_image_remove', { name });

    /**
     * Restore the original after a replacement or remove the selected thumbnail.
     */
    function removeImage() {
      const next = [...thumbnails];
      if (replaces) next[index] = replaces;
      else next.splice(index, 1);
      setFieldValue('imageDraft', next, false);
      const isSaved = saved.some(
        /**
         * Only saved pictures need to be unlinked on submit.
         */
        (entry) => entry.id === id,
      );
      if (isSaved) {
        setFieldValue('removedImageIds', [...removedImageIds, id], false);
      }
    }

    /**
     * Replace any thumbnail without changing the order of its neighbors.
     */
    function replaceImage(files?: File[]) {
      openPicker(id, files);
    }

    /**
     * Move a focused thumbnail with the arrow keys without intercepting its controls.
     */
    function moveWithKeyboard(event: KeyboardEvent<HTMLDivElement>) {
      if (!sortable || event.target !== event.currentTarget) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
      const forward = (event.key === 'ArrowRight') !== rtl;
      moveImage(index, index + (forward ? 1 : -1));
    }

    return (
      <ImageTile
        key={id}
        data-image-id={id}
        title={name}
        tabIndex={sortable ? 0 : undefined}
        role="group"
        aria-label={sortable ? intl.get('item_image_reorder', { name }) : name}
        aria-keyshortcuts={sortable ? 'ArrowLeft ArrowRight' : undefined}
        onKeyDown={moveWithKeyboard}
      >
        <img
          src={image.thumbnailUri ?? image.imageUri ?? undefined}
          alt={name}
          draggable={false}
        />
        <ReplaceImage
          label={intl.get('item_image_replace', { name })}
          onOpen={replaceImage}
        />
        <RemoveButton
          type="button"
          title={removeLabel}
          aria-label={removeLabel}
          onClick={removeImage}
        >
          <XIcon />
        </RemoveButton>
      </ImageTile>
    );
  }

  return (
    <SectionRoot
      ref={rowRef}
      data-section-id="images"
      aria-label={intl.get('item_images')}
    >
      {thumbnails.map(renderThumbnail)}
      {remaining > 0 && (
        <AddTile
          {...getRootProps()}
          data-accept={isDragAccept}
          data-reject={isDragReject}
        >
          <button
            type="button"
            aria-label={intl.get('upload_image')}
            aria-haspopup="dialog"
            title={intl.get('item_images_upload_hint')}
            onMouseDown={keepFieldFocus}
            onClick={addImages}
          >
            <PlusIcon />
          </button>
        </AddTile>
      )}
      {picker && (
        <ItemImagePickerDialog
          excluded={thumbnails}
          selection={picker.selection}
          limit={picker.replaceId != null ? 1 : remaining}
          uploading={upload.isPending}
          onUpload={uploadImages}
          onChange={selectImages}
          onClose={closePicker}
          onConfirm={confirmImages}
        />
      )}
    </SectionRoot>
  );
}

const SectionRoot = styled.section`
  display: flex;
  flex-wrap: wrap;
  contain: inline-size;
  gap: 10px;
  margin-bottom: 18px;
`;

const Tile = styled.div`
  position: relative;
  width: 88px;
  height: 88px;
  border-radius: 15px;
`;

const AddTile = styled(Tile)`
  /* Keep the upload button last while Sortable moves a thumbnail to the end. */
  order: 1;

  button {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    border-radius: inherit;
    border: none;
    color: var(--color-dashboard-navbar-item-text);
    background: rgba(143, 153, 168, 0.12);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  button:hover {
    background: rgba(143, 153, 168, 0.22);
  }

  &[data-accept='true'] button {
    background: rgba(45, 114, 210, 0.15);
    outline: 2px solid var(--color-primary);
  }

  &[data-reject='true'] button {
    outline: 2px solid var(--color-red-300);
  }
`;

const ActionButton = styled.button`
  position: absolute;
  top: 5px;
  inset-inline-start: 5px;
  display: grid;
  place-items: center;
  padding: 0;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.65);
  color: white;
  cursor: pointer;

  &:hover {
    background: rgba(0, 0, 0, 0.85);
  }
`;

const RemoveButton = styled(ActionButton)`
  inset-inline-start: auto;
  inset-inline-end: 5px;
`;

const ReplacementTarget = styled.div`
  position: absolute;
  inset: 0;
  border-radius: inherit;

  &[data-dragging='true'] {
    outline: 2px solid var(--color-primary);
  }
`;

const ImageTile = styled(Tile)`
  border: 2px solid var(--color-card-background);
  background: var(--color-card-background);
  box-shadow: 0 3px 9px rgba(0, 0, 0, 0.14);

  &[tabindex='0'] {
    cursor: grab;
    user-select: none;
  }

  &.sortable-ghost {
    opacity: 0.35;
    outline: 2px solid var(--color-primary);
  }

  &.sortable-fallback {
    cursor: grabbing;
    box-shadow: 0 6px 15px rgba(0, 0, 0, 0.24);
  }

  &.sortable-chosen,
  &.sortable-fallback {
    button {
      opacity: 0;
    }
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: 13px;
  }

  @media (hover: hover) {
    &:not(:hover):not(:focus-within) {
      button {
        opacity: 0;
      }
    }
  }
`;
