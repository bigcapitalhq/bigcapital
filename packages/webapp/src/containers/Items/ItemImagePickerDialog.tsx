import {
  Button,
  Callout,
  Classes,
  Dialog,
  DialogBody,
  DialogFooter,
  InputGroup,
  Intent,
  NonIdealState,
  Spinner,
  Text,
} from '@blueprintjs/core';
import {
  CheckIcon,
  CloudArrowUpIcon,
  GridIcon,
  ImageIcon,
  ListIcon,
  ListSortAscendingIcon,
  ListSortDescendingIcon,
  MagnifyingGlassIcon,
} from '@blueprintjs/icons/next';
import { useRef, useState, type ChangeEvent } from 'react';
import { ErrorCode, type FileRejection } from 'react-dropzone-esm';
import intl from 'react-intl-universal';
import styles from './ItemImagePickerDialog.module.scss';
import type { ItemImage } from '@bigcapital/sdk-ts';
import { AppToaster, Group, Stack } from '@/components';
import { Dropzone } from '@/components/Dropzone';
import { MIME_TYPES } from '@/components/Dropzone/mine-types';
import { useUnlinkedItemImages } from '@/hooks/query/items';

const ITEM_IMAGE_MAX_SIZE = 5 * 1024 * 1024;
const ITEM_IMAGES_ACCEPT = {
  [MIME_TYPES.png]: [],
  [MIME_TYPES.jpeg]: [],
  [MIME_TYPES.webp]: [],
};

/**
 * Report the reason a selected image could not be added.
 */
function reportRejectedImage([rejection]: FileRejection[]) {
  const code = rejection.errors[0].code;
  const message =
    code === ErrorCode.FileTooLarge
      ? 'item_image_too_large'
      : code === ErrorCode.FileInvalidType
        ? 'item_image_invalid_type'
        : 'item_image_invalid_file';

  AppToaster.show({ message: intl.get(message), intent: Intent.DANGER });
}

export const imageDropOptions = {
  accept: ITEM_IMAGES_ACCEPT,
  maxSize: ITEM_IMAGE_MAX_SIZE,
  onDropRejected: reportRejectedImage,
  useFsAccessApi: false,
  noClick: true,
  noKeyboard: true,
};

interface ItemImagePickerDialogProps {
  excluded: ItemImage[];
  selection: ItemImage[];
  limit: number;
  uploading: boolean;
  onUpload: (files: File[]) => void;
  onChange: (images: ItemImage[]) => void;
  onClose: () => void;
  onConfirm: () => void;
}

/**
 * Show unlinked item pictures and let the user confirm a selection for the form.
 */
export function ItemImagePickerDialog({
  excluded,
  selection,
  limit,
  uploading,
  onUpload,
  onChange,
  onClose,
  onConfirm,
}: ItemImagePickerDialogProps) {
  const {
    data: images = [],
    isLoading,
    isLoadingError,
    refetch,
  } = useUnlinkedItemImages();
  const [search, setSearch] = useState('');
  const [oldestFirst, setOldestFirst] = useState(false);
  const [list, setList] = useState(false);
  const openRef = useRef<(() => void) | null>(null);
  const query = search.trim().toLocaleLowerCase();
  const excludedIds = new Set<number>();
  for (const image of excluded) excludedIds.add(image.id);
  const visible = images.filter(
    /**
     * Keep matching images that have not already been added to this form.
     */
    (image) =>
      !excludedIds.has(image.id) &&
      (!query || image.originName?.toLocaleLowerCase().includes(query)),
  );
  if (oldestFirst) visible.reverse();

  const full = selection.length >= limit && limit > 1;
  const sortLabel = intl.get(
    oldestFirst ? 'item_images_newest' : 'item_images_oldest',
  );
  const viewLabel = intl.get(list ? 'item_images_grid' : 'item_images_list');

  /**
   * Open the native file chooser from the library upload area.
   */
  function openFiles() {
    openRef.current?.();
  }

  /**
   * Show new uploads at the start of the gallery even after a search.
   */
  function handleUpload(files: File[]) {
    setSearch('');
    setOldestFirst(false);
    onUpload(files);
  }

  /**
   * Filter the gallery without changing which pictures are selected.
   */
  function changeSearch(event: ChangeEvent<HTMLInputElement>) {
    setSearch(event.currentTarget.value);
  }

  /**
   * Reverse the library's chronological order.
   */
  function changeOrder() {
    setOldestFirst(!oldestFirst);
  }

  /**
   * Switch between thumbnails and full filenames.
   */
  function changeView() {
    setList(!list);
  }

  /**
   * Retry loading pictures without closing the picker.
   */
  function retry() {
    void refetch();
  }

  /**
   * Render a keyboard-accessible image choice in either display mode.
   */
  function renderChoice(image: ItemImage) {
    const name =
      image.originName || intl.get('item_image_unnamed', { id: image.id });
    const selected = selection.some(
      /**
       * Match by ID even when the server refreshes signed image URLs.
       */
      (entry) => entry.id === image.id,
    );

    /**
     * Preserve selection order when appending pictures to the item.
     */
    function toggle() {
      if (selected) {
        onChange(
          selection.filter(
            /**
             * Remove only the clicked image.
             */
            (entry) => entry.id !== image.id,
          ),
        );
      } else {
        onChange(limit === 1 ? [image] : [...selection, image]);
      }
    }

    return (
      <button
        type="button"
        className={styles.choice}
        key={image.id}
        title={name}
        aria-label={name}
        aria-pressed={selected}
        disabled={uploading || (!selected && full)}
        onClick={toggle}
      >
        <span className={styles.preview}>
          <img
            src={image.thumbnailUri ?? image.imageUri ?? undefined}
            alt=""
            loading="lazy"
          />
          {selected && <CheckIcon size={13} className={styles.check} />}
        </span>
        <Text className={styles.filename} ellipsize>
          {name}
        </Text>
      </button>
    );
  }

  return (
    <Dialog
      isOpen
      title={intl.get('item_images_select')}
      onClose={onClose}
      isCloseButtonShown={!uploading}
      canEscapeKeyClose={!uploading}
      canOutsideClickClose={!uploading}
      style={{
        width: 'min(900px, calc(100vw - 40px))',
        height: 'min(600px, 80vh)',
      }}
    >
      <DialogBody>
        <Stack spacing={18} minHeight="100%">
          <Group spacing={6} noWrap>
            <InputGroup
              autoFocus
              fill
              leftIcon={<MagnifyingGlassIcon />}
              placeholder={intl.get('item_images_search')}
              aria-label={intl.get('item_images_search')}
              value={search}
              onChange={changeSearch}
            />
            <Button
              minimal
              icon={
                oldestFirst ? (
                  <ListSortAscendingIcon />
                ) : (
                  <ListSortDescendingIcon />
                )
              }
              aria-label={sortLabel}
              title={sortLabel}
              onClick={changeOrder}
            />
            <Button
              minimal
              icon={list ? <GridIcon /> : <ListIcon />}
              aria-label={viewLabel}
              title={viewLabel}
              onClick={changeView}
            />
          </Group>

          <Dropzone
            classNames={{ root: styles.dropzone }}
            accept={ITEM_IMAGES_ACCEPT}
            maxSize={ITEM_IMAGE_MAX_SIZE}
            multiple={limit > 1}
            openRef={openRef}
            useFsAccessApi={false}
            activateOnClick={false}
            activateOnKeyboard={false}
            disabled={uploading || full}
            onDrop={handleUpload}
            onReject={reportRejectedImage}
          >
            <Stack spacing={8} align="center">
              <Button
                icon={<CloudArrowUpIcon />}
                loading={uploading}
                disabled={full}
                onClick={openFiles}
                text={intl.get('upload_image')}
              />
              <span className={Classes.TEXT_MUTED}>
                {intl.get('item_images_drop_hint')}
              </span>
            </Stack>
          </Dropzone>

          {isLoading ? (
            <Spinner size={24} />
          ) : isLoadingError ? (
            <Callout intent={Intent.DANGER}>
              <Group position="apart">
                {intl.get('item_images_load_failed')}
                <Button
                  small
                  onClick={retry}
                  text={intl.get('item_images_retry')}
                />
              </Group>
            </Callout>
          ) : visible.length ? (
            <div className={list ? styles.list : styles.grid}>
              {visible.map(renderChoice)}
            </div>
          ) : (
            <NonIdealState
              className={styles.empty}
              icon={query ? <MagnifyingGlassIcon /> : <ImageIcon />}
              iconSize={32}
              description={intl.get(query ? 'no_results' : 'item_images_empty')}
            />
          )}
        </Stack>
      </DialogBody>
      <DialogFooter
        actions={
          <>
            <Button
              onClick={onClose}
              disabled={uploading}
              text={intl.get('cancel')}
            />
            <Button
              intent={Intent.PRIMARY}
              disabled={uploading || !selection.length}
              onClick={onConfirm}
              text={intl.get('done')}
            />
          </>
        }
      >
        <span className={Classes.TEXT_MUTED} aria-live="polite">
          {intl.get('item_images_selected', { count: selection.length, limit })}
        </span>
      </DialogFooter>
    </Dialog>
  );
}
