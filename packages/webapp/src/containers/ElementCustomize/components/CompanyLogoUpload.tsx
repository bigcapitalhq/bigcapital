import { Button, Intent } from '@blueprintjs/core';
import { ArrowDownToTrayIcon, XSmallIcon } from '@blueprintjs/icons/next';
import clsx from 'classnames';
import { useRef, useState } from 'react';
import styles from './CompanyLogoUpload.module.scss';
import type { ComponentType, PropsWithChildren, ReactNode } from 'react';
import { Stack } from '@/components';
import { Dropzone, DropzoneProps } from '@/components/Dropzone';
import { MIME_TYPES } from '@/components/Dropzone/mine-types';
import { useUncontrolled } from '@/hooks/useUncontrolled';

const DropzoneWithChildren = Dropzone as unknown as ComponentType<
  PropsWithChildren<DropzoneProps> & {
    classNames?: { root?: string; content?: string };
  }
>;

export interface CompanyLogoUploadProps {
  /** Initial preview uri. */
  initialPreview?: string;

  /** The initial file object for uploading */
  initialValue?: File;

  /** The current file object for uploading */
  value?: File;

  /** Function called when the file is changed */
  onChange?: (file: File | null) => void;

  /** Props for the Dropzone component */
  dropzoneProps?: Partial<DropzoneProps>;

  /** Icon element for the upload button */
  uploadIcon?: ReactNode;

  /** Title displayed in the component */
  title?: string;

  /** Custom CSS class names for styling */
  classNames?: Record<string, string>;
}

export function CompanyLogoUpload({
  initialPreview,
  initialValue,
  value,
  onChange,
  dropzoneProps,
  uploadIcon = <ArrowDownToTrayIcon size={26} />,
  title = 'Drag images here or click to select files',
  classNames,
}: CompanyLogoUploadProps) {
  const [localValue, handleChange] = useUncontrolled<File | null>({
    value,
    initialValue,
    finalValue: null,
    onChange,
  });
  const [initialLocalPreview, setInitialLocalPreview] = useState<string | null>(
    initialPreview || null,
  );
  const openRef = useRef<() => void>(null);

  const handleRemove = () => {
    handleChange(null);
    setInitialLocalPreview(null);
  };
  const imagePreviewUrl = localValue
    ? URL.createObjectURL(localValue)
    : initialLocalPreview || '';

  return (
    <DropzoneWithChildren
      onDrop={(files) => handleChange(files[0])}
      onReject={(files) => console.log('rejected files', files)}
      maxSize={5 * 1024 ** 2}
      accept={[MIME_TYPES.png, MIME_TYPES.jpeg]}
      classNames={{
        root: clsx(styles?.root, classNames?.root),
        content: styles.dropzoneContent,
      }}
      activateOnClick={false}
      openRef={openRef}
      {...dropzoneProps}
    >
      {imagePreviewUrl ? (
        <span>
          <img src={imagePreviewUrl} alt="" className={styles.previewImage} />
          <Button
            minimal
            intent={Intent.DANGER}
            onClick={handleRemove}
            icon={<XSmallIcon />}
            className={styles?.removeButton}
          />
        </span>
      ) : (
        <Stack spacing={10} align="center" className={styles.contentPrePreview}>
          {title && <span className={styles.title}>{title}</span>}
          <Button
            intent="none"
            onClick={() => openRef.current?.()}
            style={{ pointerEvents: 'all' }}
            minimal
            outlined
            small
          >
            {'Upload File'}
          </Button>
        </Stack>
      )}
    </DropzoneWithChildren>
  );
}
