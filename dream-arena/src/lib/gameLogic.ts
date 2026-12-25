export const calculateNewGroup = (currentGroupId: number, currentGroupCount: number) => {
  let assignedGroupId = currentGroupId;
  let newGroupCount = currentGroupCount + 1;

  if (newGroupCount > 100) {
    assignedGroupId += 1;
    newGroupCount = 1;
  }
  
  return { assignedGroupId, newGroupCount };
};

export const formatDecimalNumber = (val: number | string | null | undefined): string => {
  if (val === null || val === undefined) return "0.00";
  const num = typeof val === 'number' ? val : parseFloat(val);
  if (isNaN(num)) return "0.00";
  const fixed3 = num.toFixed(3);
  if (fixed3.endsWith('.000')) {
    return num.toFixed(2);
  }
  if (fixed3.endsWith('0')) {
    return num.toFixed(2);
  }
  return fixed3;
};
