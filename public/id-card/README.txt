Parent ID Card template images

Place your template PNG/JPG files here with EXACTLY these names:

  front.png  — Front side of the parent identity card
  back.png   — Back side (Child/Children Details)

Requirements:
- Both files must be PNG or JPG format
- The app will use them as the background of the ID card
- Dynamic data (name, photo, QR code, dates, etc.) is overlaid on top
  using absolute percentage-based positioning

If you need to adjust the position of any field, edit:
  src/components/admission/Step12Print.tsx
  — ParentIdCardFront  for front-side field positions
  — ParentIdCardBack   for back-side photo / text positions

The coordinate values (top / left as %) are measured from the
top-left corner of the card image (1218 × 768 px reference).
