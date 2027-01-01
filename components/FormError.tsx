/** An error about a whole form. `useFormState` gives it the focus, so that it is read out each time, also when it is the same again. */
export const FormError = ({ text }: { text?: string }) =>
  text ? (
    <p role="alert" tabIndex={-1} data-form-error className="warning">
      {text}
    </p>
  ) : null;
