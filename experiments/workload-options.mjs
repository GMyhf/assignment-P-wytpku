// Parameters used only to choose a recorded workload batch and validate
// row counts. The actual Cartesian products live in C++ and Python.
const grids = {
  workload: {
    prefix:'--', maximum:32, total:12284,
    expected:{row:4500,tile:4500,inplace:900,heap:1584,merge:324,uniform:224,hot:224,cycle:28},
  },
  confirm: {
    prefix:'--confirm-', maximum:48, total:12568,
    expected:{row:4960,tile:4960,inplace:240,heap:1920,merge:200,uniform:128,hot:128,cycle:32},
  },
  third: {
    prefix:'--third-', maximum:64, total:3940,
    expected:{row:960,tile:960,inplace:108,heap:1600,merge:96,uniform:96,hot:96,cycle:24},
  },
};

export function workloadOptions(allowSample) {
  const flags = process.argv.slice(2);
  const sample = allowSample && flags.includes('--sample');
  const group = flags.includes('--third') ? 'third' : flags.includes('--confirm') ? 'confirm' : 'workload';
  if (flags.length !== Number(sample)+Number(group!=='workload')) {
    throw new Error('choose one of --confirm or --third, or omit both for the first grid');
  }
  return { ...grids[group], group, sample };
}
