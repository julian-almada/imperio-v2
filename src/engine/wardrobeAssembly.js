export function wardrobeMembers(form) {
  if (form?.selectedFurnitureType !== "placard" || !Array.isArray(form.wardrobePlacements)) return [];
  return form.wardrobePlacements.filter(item => item?.id && item.snapshot?.placard);
}

export function wardrobeMemberForm(form, member) {
  return {
    ...form,
    furniture: member.snapshot.furniture || {},
    placard: member.snapshot.placard,
    manualNotches: member.snapshot.manualNotches || [],
    wardrobePlacements: []
  };
}
