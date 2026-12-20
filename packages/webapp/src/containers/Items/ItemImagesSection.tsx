import { Icon, Intent } from '@blueprintjs/core';
import { useFormikContext } from 'formik';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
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
import type { ItemFormValues } from './types';
import type { ItemImage, ItemImageRole } from '@bigcapital/sdk-ts';
import { AppToaster } from '@/components';
import { useUploadUnlinkedItemImages } from '@/hooks/query/items';

export const ITEM_IMAGES_MAX_COUNT = 15;

const IMAGE_TYPE_LABELS = {
  front: 'item_images_front',
  rear: 'item_images_rear',
  other: 'item_images_other',
};

const SINGLE_ROLES = ['front', 'rear'] as const;
type SingleRole = (typeof SINGLE_ROLES)[number];

interface PickerState {
  replace?: SingleRole;
  selection: ItemImage[];
  preserveUntouchedName: boolean;
}

/** Keep the active form field focused when opening the picker with the mouse. */
function keepFieldFocus(event: MouseEvent<HTMLButtonElement>) {
  event.preventDefault();
}

/**
 * Single-image dropzone used for the front and rear roles.
 */
function ReplaceImage({
  label,
  onOpen,
}: {
  label: string;
  onOpen: (files?: File[]) => void;
}) {
  /** Open the library for replacement without uploading a file. */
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
        <Icon icon="exchange" size={14} />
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
  const thumbnails = imageDraft ?? saved;
  const availableRoles = SINGLE_ROLES.filter(
    /** A thumbnail's role stays with the image when the order changes. */
    (role) =>
      !thumbnails.some(
        /** Check whether this role is already filled. */
        (image) => image.type === role,
      ),
  );
  const remaining = ITEM_IMAGES_MAX_COUNT - thumbnails.length;
  const [picker, setPicker] = useState<PickerState | null>(null);
  const upload = useUploadUnlinkedItemImages();
  const rowRef = useRef<HTMLElement>(null);
  const sortable = thumbnails.length > 1 && !isSubmitting;

  /** Move a saved or pending image without changing its role or file. */
  const moveImage = useCallback(
    /** Insert the moved thumbnail at the requested position in the form draft. */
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
    /** Keep local sorting separate from the dropzones that accept external files. */
    () => {
      const row = rowRef.current;
      if (!row || !sortable) return;
      const sorter = Sortable.create(row, {
        draggable: '[data-image-id]',
        filter: 'button, select, input, option',
        preventOnFilter: false,
        forceFallback: true,
        fallbackOnBody: true,
        fallbackTolerance: 4,
        delayOnTouchOnly: true,
        delay: 150,
        animation: 150,
        /** Restore the DOM before React reconciles the new order by image ID. */
        onEnd({ item, oldDraggableIndex: from, newDraggableIndex: to }) {
          if (from == null || to == null) return;
          item.remove();
          row.insertBefore(item, row.children[from] ?? null);
          moveImage(from, to);
        },
      });
      /** Detach pointer listeners when the gallery changes or unmounts. */
      return () => sorter.destroy();
    },
    [sortable, moveImage],
  );

  /** Stage dropped or chosen files and preselect the newly uploaded pictures. */
  function uploadImages(files: File[], state = picker) {
    if (!state || upload.isPending) return;
    const single = !!state.replace || remaining === 1;
    const slots = single ? 1 : remaining - state.selection.length;
    if (files.length > slots) {
      AppToaster.show({
        message: intl.get('item_image_limit_reached'),
        intent: Intent.WARNING,
      });
    }
    if (slots <= 0) return;
    upload.mutate(files.slice(0, slots), {
      /** Keep the existing selection unless replacing a single thumbnail. */
      onSuccess(images) {
        setPicker({
          ...state,
          selection: single ? images : [...state.selection, ...images],
        });
      },
      /** Keep the library open so a failed upload can be retried. */
      onError() {
        AppToaster.show({
          message: intl.get('item_images_upload_failed'),
          intent: Intent.DANGER,
        });
      },
    });
  }

  /** Open the library for additions or for replacing one existing role. */
  function openPicker(replace?: SingleRole, files?: File[]) {
    const state = {
      replace,
      selection: [],
      preserveUntouchedName: isNewMode && !values.name && !touched.name,
    };
    setPicker(state);
    if (files) uploadImages(files, state);
  }

  /** Discard the dialog selection while retaining uploaded pictures in the library. */
  function closePicker() {
    // Opening the dialog blurs the automatically focused name before the user types.
    if (picker?.preserveUntouchedName) setFieldTouched('name', false, false);
    setPicker(null);
  }

  /** Change only the tentative selection until the user confirms. */
  function selectImages(selection: ItemImage[]) {
    if (picker) setPicker({ ...picker, selection });
  }

  /** Fill available front and rear slots before adding the remaining photos. */
  function confirmImages() {
    if (!picker) return;
    const { replace, selection } = picker;
    const next = [...thumbnails];
    if (replace) {
      const index = next.findIndex(
        /** Replace the photo in its current position, including after a drag. */
        (image) => image.type === replace,
      );
      next[index] = { ...selection[0], type: replace };
    } else {
      for (const [index, image] of selection.entries()) {
        next.push({ ...image, type: availableRoles[index] ?? 'other' });
      }
    }
    setFieldValue('imageDraft', next, false);
    closePicker();
  }

  /** Open the library to select additional item images. */
  function addImages() {
    openPicker();
  }

  const { getRootProps, isDragAccept, isDragReject } = useDropzone({
    ...imageDropOptions,
    /** Let a drop onto the plus tile start an upload in the same picker. */
    onDropAccepted: (files) => openPicker(undefined, files),
    disabled: remaining <= 0,
  });

  /** Render image controls over the thumbnail on hover and keyboard focus. */
  function renderThumbnail(image: ItemImage, index: number) {
    const { id, type: role, originName } = image;
    const label = intl.get(IMAGE_TYPE_LABELS[role]);
    const name = originName || label;
    const removeLabel = intl.get('item_image_remove', { name });
    const pending = !saved.some(
      /** Only new selections need to be linked when saving the item. */
      (entry) => entry.id === id,
    );
    const replaced =
      pending &&
      role !== 'other' &&
      saved.find(
        /** Restore a replaced image if the user discards its pending replacement. */
        (entry) => entry.type === role && !removedImageIds.includes(entry.id),
      );
    const canChangeRole =
      pending && !replaced && (role !== 'other' || availableRoles.length > 0);

    /** Discard a pending selection or unlink a saved image on save. */
    function removeImage() {
      const next = [...thumbnails];
      if (replaced) next[index] = replaced;
      else next.splice(index, 1);
      setFieldValue('imageDraft', next, false);
      if (!pending) {
        setFieldValue('removedImageIds', [...removedImageIds, id], false);
      }
    }

    /** Replace a front or rear image in place. */
    function replaceImage(files?: File[]) {
      if (role !== 'other') openPicker(role, files);
    }

    /** Reassign the selected image to an available role. */
    function changeRole(event: ChangeEvent<HTMLSelectElement>) {
      const type = event.target.value as ItemImageRole;
      const next = [...thumbnails];
      next[index] = { ...image, type };
      setFieldValue('imageDraft', next, false);
    }

    /** Move a focused thumbnail with the arrow keys without intercepting its controls. */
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
        title={label}
        tabIndex={sortable ? 0 : undefined}
        role="group"
        aria-label={sortable ? intl.get('item_image_reorder', { name }) : label}
        aria-keyshortcuts={sortable ? 'ArrowLeft ArrowRight' : undefined}
        onKeyDown={moveWithKeyboard}
      >
        <img
          src={image.thumbnailUri ?? image.imageUri ?? undefined}
          alt={name}
          draggable={false}
        />
        {role !== 'other' && (
          <ReplaceImage
            label={intl.get('item_image_replace', { name })}
            onOpen={replaceImage}
          />
        )}
        <RemoveButton
          type="button"
          title={removeLabel}
          aria-label={removeLabel}
          onClick={removeImage}
        >
          <Icon icon="cross" size={16} />
        </RemoveButton>
        {canChangeRole && (
          <RoleSelect value={role} onChange={changeRole} aria-label={label}>
            {(role === 'front' || availableRoles.includes('front')) && (
              <option value="front">{intl.get('item_image_role_front')}</option>
            )}
            {(role === 'rear' || availableRoles.includes('rear')) && (
              <option value="rear">{intl.get('item_image_role_rear')}</option>
            )}
            <option value="other">{intl.get('other')}</option>
          </RoleSelect>
        )}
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
            <Icon icon="plus" size={16} />
          </button>
        </AddTile>
      )}
      {picker && (
        <ItemImagePickerDialog
          excluded={thumbnails}
          selection={picker.selection}
          limit={picker.replace ? 1 : remaining}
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

const RoleSelect = styled.select`
  position: absolute;
  inset-inline: 5px;
  bottom: 5px;
  width: calc(100% - 10px);
  padding: 4px;
  border: 0;
  border-radius: 9px;
  font-size: 11px;
  background: rgba(0, 0, 0, 0.65);
  color: white;
  cursor: pointer;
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
    button,
    select {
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
      button,
      select {
        opacity: 0;
      }
    }
  }
`;
